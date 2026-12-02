import { expect, test } from '@playwright/test';
import { mockApi } from './fixtures.js';
import ui from '../../src/locales/zh-CN/shared/authorization.js';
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
  await mockApi(page, { activeContextId: 'ctx-admin', contextPatch: { adminLevel: 'super_admin' } });
  const capabilities = ['venue.purposes.share', 'venue.purposes.receive', 'venue.activityRules.share', 'venue.activityRules.receive', 'venue.bookingWindows.receive', 'hr.departments.share', 'hr.departments.receive', 'hr.identities.receive', 'hr.assignmentNatures.receive', 'authorization.schemes.share'];
  await page.route('**/api/getCurrentAuthorizationAccess', route => route.fulfill({ json: { status: 'success', mode: 'enforced', organizationId: 'org-1', contextId: 'ctx-admin', role: 'admin', capabilities, grantedCapabilities: capabilities } }));
  const calls = [], state = { value: options.state || 'available', enabled: true }, rows = options.entries || entries;
  const record = () => ({ id: options.id || 'batch-a', version: 1, legacy: !!options.legacy,
    state: state.value, enabled: state.enabled, shareAvailable: state.enabled, sourceOrganizationName: 'Source organization', createdAt: '2026-11-29T08:15:00.000Z',
    targetOrganizations: options.targetOrganizations || [{ id: 'target-a', name: 'Target organization A', state: state.value }, { id: 'target-b', name: 'Target organization B', state: 'available' }],
    items: rows.map(item => ({ ...item, resultId: state.value === 'applied' ? 'result-' + item.id : undefined, activation: options.activation || item.activation })) });
  await page.route('**/api/getOrganizationConfigurationBatchWorkspace', route => {
    const data = route.request().postDataJSON(); calls.push({ name: 'workspace', data });
    return route.fulfill({ json: { status: 'success', items: data.tab === 'source' ? (options.sources || sources) : [record()], organizations: [{ id: 'target-a', name: 'Target organization A' }, { id: 'target-b', name: 'Target organization B' }], next: '', maxItems: options.maxItems || 100, maxTargets: options.maxTargets || 100 } });
  });
  const prepared = () => ({ status: 'success', batch: record(), editors: rows.map(item => ({ itemId: item.id,
    candidates: options.candidates?.[item.id] || (['venue.activityRules','venue.bookingWindows'].includes(item.kind) ? { references: [{ token: 'venueId', kind: 'venue', label: 'Original venue' }], choices: { venue: [{ id: 'target-venue', name: 'Target venue' }] } } : { references: [], choices: {} }),
    references: options.resolved?.[item.id] || {} })) });
  await page.route('**/api/prepareOrganizationConfigurationBatch', route => { calls.push({ name: 'prepare', data: route.request().postDataJSON() }); return route.fulfill({ json: prepared() }); });
  for (const [name, api] of [['share','shareOrganizationConfigurationBatch'],['copy','copyOrganizationConfigurationBatch'],['revoke','revokeOrganizationConfigurationBatch']]) {
    await page.route('**/api/' + api, route => { calls.push({ name, data: route.request().postDataJSON() });
      if (name === 'copy') state.value = 'applied';
      if (name === 'revoke') { state.enabled = false; state.value = 'revoked'; }
      return route.fulfill({ json: { status: 'success', id: options.id || 'batch-a', legacy: !!options.legacy } }); });
  }
  return { calls, state, record, prepared };
}
async function tab(page, value) { await page.getByRole('navigation').getByRole('button', { name: text[value], exact: true }).click(); }
async function receive(page) { await tab(page, 'incoming'); await page.locator('.copy-batch').getByRole('button', { name: batch.receive, exact: true }).click(); }
async function confirm(page, label = text.confirmCopy) { await page.getByRole('dialog').getByRole('button', { name: label, exact: true }).click(); }
async function apply(page) { await page.getByRole('button', { name: batch.apply, exact: true }).click(); }
async function settleAnimations(page) { await page.evaluate(() => Promise.all(document.getAnimations().filter(animation => Number.isFinite(animation.effect?.getTiming().iterations)).map(animation => animation.finished.catch(() => {})))); }
async function noOverflow(page) { expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true); }
async function expandConfigurations(page) {
  for (const button of await page.locator('.copy-category-toggle').all()) await button.click();
  for (const button of await page.locator('.copy-configuration-toggle').all()) await button.click();
}

test('receiving keeps all contents and asks only for missing choices before one copy', async ({ page }) => {
  const { calls } = await setup(page); const errors = []; page.on('pageerror', error => errors.push(error.message));
  await page.goto('/web/admin/organization-copy'); await tab(page, 'incoming');
  await expect(page.getByRole('navigation').getByRole('button')).toHaveCount(3); await expect(page.getByLabel(text.kind, { exact: true })).toHaveCount(0);
  await page.getByLabel(batch.searchBatches).fill('Meeting'); await expect(page.locator('.copy-batch')).toHaveCount(1);
  await page.getByRole('button', { name: batch.expand, exact: true }).click();
  await expandConfigurations(page);
  await expect(page.locator('.copy-batch-contents')).toContainText('Meeting'); await expect(page.locator('.copy-batch-contents')).toContainText('Department');
  await settleAnimations(page); await page.screenshot({ path: test.info().outputPath('organization-copy-expanded.png'), fullPage: true, animations: 'disabled' }); await noOverflow(page);
  await page.getByRole('button', { name: batch.receive, exact: true }).click(); await expect(page.locator('.copy-detail-item')).toHaveCount(1);
  await expect(page.getByRole('button', { name: batch.apply, exact: true })).toBeDisabled(); await expect(page.getByRole('button', { name: batch.preview, exact: true })).toHaveCount(0);
  await page.getByLabel('Original venue', { exact: true }).selectOption('target-venue');
  const actions = await page.locator('.copy-actions > button').evaluateAll(nodes => nodes.map(node => { const r = node.getBoundingClientRect(), css = getComputedStyle(node); return { top: r.top, height: r.height, width: r.width, align: css.alignItems, justify: css.justifyContent }; }));
  expect(actions).toHaveLength(2); expect(Math.abs(actions[0].top - actions[1].top)).toBeLessThan(1); expect(Math.abs(actions[0].height - actions[1].height)).toBeLessThan(1);
  for (const action of actions) { expect(action.height).toBeGreaterThanOrEqual(40); expect(action.height).toBeLessThan(70); expect(action.width).toBeGreaterThan(80); expect(action.align).toBe('center'); expect(action.justify).toBe('center'); }
  await settleAnimations(page); await page.screenshot({ path: test.info().outputPath('organization-copy-missing-choice.png'), fullPage: true, animations: 'disabled' }); await noOverflow(page); await apply(page);
  await expect(page.locator('.copy-batch .panel-head')).toContainText(batch.applied); await expect(page.getByRole('dialog')).toHaveCount(0);
  const copied = calls.filter(call => call.name === 'copy'); expect(copied).toHaveLength(1);
  expect(copied[0].data).toMatchObject({ id: 'batch-a', version: 1, legacy: false, items: [{ itemId: 'item-a', references: { venueId: 'target-venue' } }, { itemId: 'item-b', references: {} }] });
  expect(copied[0].data.requestId).toBeTruthy(); expect(copied[0].data.previewToken).toBeUndefined();
  await settleAnimations(page); await page.screenshot({ path: test.info().outputPath('organization-copy-direct.png'), fullPage: true, animations: 'disabled' }); await noOverflow(page); expect(errors).toEqual([]);
});

test('no missing references copies immediately without a draft or confirmation', async ({page}) => {
  const {calls} = await setup(page,{entries:[entries[1]]}); await page.goto('/web/admin/organization-copy'); await receive(page);
  await expect(page.locator('.copy-batch .panel-head')).toContainText(batch.applied); expect(calls.filter(call=>call.name==='prepare')).toHaveLength(1); expect(calls.filter(call=>call.name==='copy')).toHaveLength(1);
  await expect(page.locator('.copy-detail-item')).toHaveCount(0); await expect(page.getByRole('dialog')).toHaveCount(0); await expect(page.getByRole('navigation').getByRole('button',{name:text.drafts,exact:true})).toHaveCount(0);
});

test('same-batch identity mappings stay automatic and are submitted intact',async({page})=>{
  const rows=[{id:'nature-a',kind:'hr.assignmentNatures',name:'Nature',payload:{name:'Nature'}},{id:'identity-a',kind:'hr.identities',name:'Identity',payload:{name:'Identity',natureReferences:[{id:'source-nature',name:'Source nature'}]}}];
  const {calls}=await setup(page,{entries:rows,candidates:{'identity-a':{references:[],choices:{nature:[{id:'batch:nature-a',batchItemId:'nature-a',name:'Nature'}]}}},resolved:{'identity-a':{natureIds:['batch:nature-a'],natureMapping:{'source-nature':'batch:nature-a'}}}});
  await page.goto('/web/admin/organization-copy');await receive(page);await expect(page.locator('.copy-batch .panel-head')).toContainText(batch.applied);await expect(page.getByLabel('Source nature',{exact:true})).toHaveCount(0);
  expect(calls.find(call=>call.name==='copy').data.items[1].references).toEqual({natureIds:['batch:nature-a'],natureMapping:{'source-nature':'batch:nature-a'}});
});

for(const unknown of [false,true]) test('identity nature selection follows the server requirement '+unknown,async({page})=>{
  const {calls}=await setup(page,{entries:[{id:'identity-a',kind:'hr.identities',name:'Identity',payload:{name:'Identity',...(unknown?{}:{natureReferences:[]})}}],candidates:{'identity-a':{references:[],requiresNatureSelection:unknown,choices:{nature:[{id:'nature-a',name:'Nature'}]}}}});
  await page.goto('/web/admin/organization-copy');await receive(page);
  if(unknown){await expect(page.getByRole('button',{name:batch.apply,exact:true})).toBeDisabled();await page.getByRole('button',{name:'Nature',exact:true}).click();await apply(page);}
  await expect(page.locator('.copy-batch .panel-head')).toContainText(batch.applied);expect(calls.find(call=>call.name==='copy').data.items[0].references).toEqual({natureIds:unknown?['nature-a']:[],natureMapping:{}});
});

test('old drafts share one pending filter and copy in place',async({page})=>{
  const {calls}=await setup(page,{state:'draft',entries:[entries[1]]});await page.goto('/web/admin/organization-copy');await tab(page,'incoming');
  await expect(page.locator('.copy-controls').getByRole('button',{name:batch.available,exact:true})).toHaveCount(1);await page.locator('.copy-controls').getByRole('button',{name:batch.available,exact:true}).click();await expect(page.locator('.copy-batch')).toHaveCount(1);
  await page.locator('.copy-batch').getByRole('button',{name:batch.receive,exact:true}).click();await expect(page.locator('.copy-batch .panel-head')).toContainText(batch.applied);expect(calls.filter(call=>call.name==='copy')).toHaveLength(1);
});

test('applied content goes to ordinary management without a special enable step',async({page})=>{
  await setup(page,{state:'applied',entries:[entries[1]]});await page.goto('/web/admin/organization-copy');await tab(page,'incoming');await page.getByRole('button',{name:batch.expand,exact:true}).click();
  await expandConfigurations(page);
  await expect(page.getByRole('button',{name:text.enable,exact:true})).toHaveCount(0);await expect(page.getByText(batch.activationNotice,{exact:true})).toHaveCount(0);await page.getByRole('button',{name:text.editCopied,exact:true}).click();await expect(page).toHaveURL(/copyKind=hr.departments/);await expect(page).toHaveURL(/copyId=result-item-b/);
});

test('a business rejection preserves mappings for explicit retry',async({page})=>{
  const {calls,state}=await setup(page);let failed=false;await page.route('**/api/copyOrganizationConfigurationBatch',route=>{calls.push({name:'copy',data:route.request().postDataJSON()});if(!failed){failed=true;return route.fulfill({json:{status:'invalid_copy_reference'}});}state.value='applied';return route.fulfill({json:{status:'success',id:'batch-a'}});});
  await page.goto('/web/admin/organization-copy');await receive(page);const select=page.getByLabel('Original venue',{exact:true});await select.selectOption('target-venue');await select.selectOption('');await expect(page.getByRole('button',{name:batch.apply,exact:true})).toBeDisabled();await select.selectOption('target-venue');await apply(page);
  await expect(page.getByRole('alert')).toBeVisible();await expect(select).toHaveValue('target-venue');await expect(page.locator('.copy-detail-item')).toHaveCount(1);await apply(page);await expect(page.locator('.copy-batch .panel-head')).toContainText(batch.applied);const writes=calls.filter(call=>call.name==='copy');expect(writes).toHaveLength(2);expect(writes[0].data).toEqual(writes[1].data);
});

test('legacy single share retains its share identity through direct copying',async({page})=>{
  const {calls}=await setup(page,{legacy:true,id:'old-share',entries:[{id:'old-share',kind:'venue.purposes',payload:{text:'Legacy purpose'}}]});await page.goto('/web/admin/organization-copy');await receive(page);await expect(page.locator('.copy-batch .panel-head')).toContainText(batch.applied);
  expect(calls.find(call=>call.name==='prepare').data).toEqual({id:'old-share',legacy:true,tab:'incoming'});expect(calls.find(call=>call.name==='copy').data).toMatchObject({id:'old-share',legacy:true,items:[{itemId:'old-share',references:{}}]});
});

test('preparation failures retain mappings from every group and never replay the copy',async({page})=>{
  const rows=Array.from({length:5},(_,index)=>({...entries[0],id:'item-'+index,name:'Meeting '+index}));const {calls,prepared}=await setup(page,{entries:rows});await page.route('**/api/copyOrganizationConfigurationBatch',route=>{calls.push({name:'copy',data:route.request().postDataJSON()});return route.fulfill({json:{status:'invalid_copy_reference'}});});
  await page.goto('/web/admin/organization-copy');await receive(page);await expect(page.locator('.copy-detail-item select')).toHaveCount(5);for(const select of await page.locator('.copy-detail-item select').all())await select.selectOption('target-venue');await apply(page);await expect(page.getByRole('alert')).toBeVisible();
  let failures=0;await page.route('**/api/prepareOrganizationConfigurationBatch',route=>{if(failures<2){failures++;return route.fulfill({json:{status:'invalid_copy_reference'}});}return route.fulfill({json:prepared()});});
  for(let attempt=0;attempt<2;attempt++){await page.getByRole('alert').getByRole('button',{name:ui.retry,exact:true}).click();await expect.poll(()=>failures).toBe(attempt+1);for(const select of await page.locator('.copy-detail-item select').all())await expect(select).toHaveValue('target-venue');}
  await page.getByRole('alert').getByRole('button',{name:ui.retry,exact:true}).click();await expect(page.getByRole('alert')).toHaveCount(0);await expect(page.getByRole('button',{name:batch.apply,exact:true})).toBeEnabled();for(const select of await page.locator('.copy-detail-item select').all())await expect(select).toHaveValue('target-venue');expect(calls.filter(call=>call.name==='copy')).toHaveLength(1);
});

for(const action of ['share','copy','revoke']) test('unknown '+action+' result refreshes without replaying',async({page})=>{
  const {state}=await setup(page),writes=[];const api={share:'shareOrganizationConfigurationBatch',copy:'copyOrganizationConfigurationBatch',revoke:'revokeOrganizationConfigurationBatch'}[action];await page.route('**/api/'+api,route=>{writes.push(route.request().postDataJSON());if(action==='copy')state.value='applied';if(action==='revoke'){state.value='revoked';state.enabled=false;}return route.abort('connectionreset');});await page.goto('/web/admin/organization-copy');
  if(action==='share'){await page.locator('.copy-source-choice').first().click();await page.getByRole('button',{name:batch.shareSelected,exact:true}).click();await page.getByRole('button',{name:'Target organization A',exact:true}).click();await page.getByRole('button',{name:batch.confirmShare,exact:true}).click();await confirm(page,batch.confirmShare);}
  if(action==='copy'){await receive(page);await page.getByLabel('Original venue',{exact:true}).selectOption('target-venue');await apply(page);}
  if(action==='revoke'){await tab(page,'outgoing');await page.getByRole('button',{name:text.revoke,exact:true}).click();await confirm(page,text.revoke);}
  await expect(page.getByRole('alert')).toContainText(batch.resultUnknown);await expect(page.getByRole('dialog')).toHaveCount(0);await page.getByRole('alert').getByRole('button',{name:ui.retry,exact:true}).click();await expect(page.getByRole('alert')).toHaveCount(0);expect(writes).toHaveLength(1);
  if(action==='copy'){await expect(page.locator('.copy-batch .panel-head')).toContainText(batch.applied);await expect(page.getByRole('navigation').getByRole('button',{name:text.incoming,exact:true})).toHaveAttribute('aria-current','page');}
  if(action==='share'){await tab(page,'source');await expect(page.locator('.copy-composer')).toBeVisible();await expect(page.getByRole('button',{name:'Target organization A',exact:true})).toHaveAttribute('aria-pressed','true');}
  if(action==='revoke'){await expect(page.locator('.copy-batch .panel-head')).toContainText(batch.revoked);await expect(page.getByRole('button',{name:text.revoke,exact:true})).toHaveCount(0);}
});

test('group selection preserves hidden selections and shares once to multiple recipients', async ({ page }) => {
  const { calls } = await setup(page); await page.goto('/web/admin/organization-copy');
  await page.locator('.copy-source-group').first().getByRole('button', { name: batch.selectGroup, exact: true }).click();
  await page.getByLabel(batch.searchSource).fill('Department'); await page.locator('.copy-controls').getByRole('button', { name: batch.selectVisible, exact: true }).click();
  await expect(page.getByText(batch.selectedItems(3), { exact: true })).toBeVisible(); await page.getByRole('button', { name: batch.shareSelected, exact: true }).click();
  await page.getByLabel(batch.searchOrganizations).fill('A'); await page.getByRole('button', { name: 'Target organization A', exact: true }).click();
  await page.getByLabel(batch.searchOrganizations).fill('B'); await page.locator('.copy-composer').getByRole('button', { name: batch.selectVisible, exact: true }).click();
  await expect(page.getByText(batch.selectedOrganizations(2), { exact: true })).toBeVisible(); await page.getByRole('button', { name: batch.confirmShare, exact: true }).click();
  await expect(page.getByRole('dialog')).toContainText(batch.itemCount(3)); await expect(page.getByRole('dialog')).toContainText(batch.organizationCount(2)); await expect(page.getByRole('dialog')).toContainText('Target organization A'); await expect(page.getByRole('dialog')).toContainText('Target organization B'); await expect(page.getByLabel(batch.searchOrganizations)).toBeDisabled();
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

test('all pages finish before searching and an empty authorized page keeps scanning',async({page})=>{
  const {record}=await setup(page);const requested=[];
  await page.route('**/api/getOrganizationConfigurationBatchWorkspace',route=>{const data=route.request().postDataJSON();requested.push(data.after);return route.fulfill({json:{status:'success',items:data.after==='next-b'?[record()]:[],next:data.after===''?'next-a':data.after==='next-a'?'next-b':''}});});
  await page.goto('/web/admin/organization-copy');await tab(page,'incoming');await page.getByLabel(batch.searchBatches).fill('Department');await expect(page.locator('.copy-batch')).toHaveCount(1);expect(requested.slice(-3)).toEqual(['','next-a','next-b']);
});

test('revoking a share acts on every recipient and never on individual items',async({page})=>{
  const {calls}=await setup(page);await page.goto('/web/admin/organization-copy');await tab(page,'outgoing');await page.getByRole('button',{name:batch.expand,exact:true}).click();await expect(page.locator('.copy-batch-contents')).toContainText('Target organization A');await expect(page.locator('.copy-batch-contents')).toContainText('Target organization B');await page.getByRole('button',{name:text.revoke,exact:true}).click();await expect(page.getByRole('dialog')).toContainText(batch.revokeNotice);await confirm(page,ui.cancel);expect(calls.filter(call=>call.name==='revoke')).toHaveLength(0);
  await page.getByRole('button',{name:text.revoke,exact:true}).click();await confirm(page,text.revoke);await expect.poll(()=>calls.filter(call=>call.name==='revoke').length).toBe(1);expect(calls.find(call=>call.name==='revoke').data).toEqual({id:'batch-a',version:1,legacy:false});
});

test('source limits refuse excess selections without truncating or writing',async({page})=>{
  const {calls}=await setup(page,{maxItems:2,maxTargets:1});await page.goto('/web/admin/organization-copy');
  await page.locator('.copy-controls').getByRole('button',{name:batch.selectVisible,exact:true}).click();await page.getByRole('button',{name:batch.shareSelected,exact:true}).click();
  await expect(page.getByRole('alert')).toContainText(batch.itemLimit(2));await expect(page.locator('.copy-composer')).toHaveCount(0);await expect(page.getByText(batch.selectedItems(3),{exact:true})).toBeVisible();
  await page.locator('.copy-source-item').first().getByRole('button',{name:batch.shareSingle,exact:true}).click();await page.locator('.copy-composer').getByRole('button',{name:batch.selectVisible,exact:true}).click();await page.getByRole('button',{name:batch.confirmShare,exact:true}).click();
  await expect(page.getByRole('alert')).toContainText(batch.organizationLimit(1));await expect(page.getByText(batch.selectedOrganizations(2),{exact:true})).toBeVisible();await expect(page.getByRole('dialog')).toHaveCount(0);expect(calls.filter(call=>call.name==='share')).toHaveLength(0);
});

test('source selection and recipient controls remain usable at every viewport',async({page})=>{
  await setup(page);await page.goto('/web/admin/organization-copy');await expect(page.locator('.copy-source-item')).toHaveCount(3);
  const shortcutMetrics=await page.locator('.copy-source-item .btn-quiet').evaluateAll(nodes=>nodes.map(node=>{const range=document.createRange();range.selectNodeContents(node);const style=getComputedStyle(node);return {textHeight:range.getBoundingClientRect().height,lineHeight:parseFloat(style.lineHeight),height:node.getBoundingClientRect().height,minHeight:parseFloat(style.getPropertyValue('--ui-compact-height'))};}));
  for(const metrics of shortcutMetrics){expect(metrics.textHeight).toBeLessThanOrEqual(metrics.lineHeight+1);expect(metrics.height).toBeGreaterThanOrEqual(metrics.minHeight);expect(metrics.height).toBeLessThan(70);}
  const checkButtons=async()=>{
    const sizes=await page.locator('.copy-toolbar .btn, .copy-actions .btn').evaluateAll(nodes=>nodes.filter(node=>node.getBoundingClientRect().width).map(node=>{const rect=node.getBoundingClientRect(),style=getComputedStyle(node),range=document.createRange();range.selectNodeContents(node);return {x:rect.x,right:rect.right,width:rect.width,height:rect.height,textWidth:range.getBoundingClientRect().width,align:style.alignItems,justify:style.justifyContent};}));
    for(const box of sizes){expect(box.height).toBeGreaterThanOrEqual(40);expect(box.height).toBeLessThan(70);expect(box.width).toBeGreaterThanOrEqual(44);expect(box.textWidth).toBeLessThan(box.width);expect(box.align).toBe('center');expect(box.justify).toBe('center');expect(box.x).toBeGreaterThanOrEqual(0);expect(box.right).toBeLessThanOrEqual(page.viewportSize().width+1);}await noOverflow(page);
  };
  await checkButtons();await settleAnimations(page); await page.screenshot({path:test.info().outputPath('copy-batch-source.png'),fullPage:true,animations:'disabled'});
  await page.locator('.copy-controls').getByRole('button',{name:batch.selectVisible,exact:true}).click();await page.getByRole('button',{name:batch.shareSelected,exact:true}).click();await page.locator('.copy-composer').getByRole('button',{name:batch.selectVisible,exact:true}).click();await checkButtons();await page.evaluate(()=>window.scrollTo(0,0));await settleAnimations(page); await page.screenshot({path:test.info().outputPath('copy-batch-recipients.png'),fullPage:true,animations:'disabled'});
});


test('an unknown unapplied copy restores choices and request id only on an explicit second click',async({page})=>{
  const {state}=await setup(page),writes=[];
  await page.route('**/api/copyOrganizationConfigurationBatch',route=>{writes.push(route.request().postDataJSON());if(writes.length===1)return route.abort('connectionreset');state.value='applied';return route.fulfill({json:{status:'success',id:'batch-a'}});});
  await page.goto('/web/admin/organization-copy');await receive(page);await page.getByLabel('Original venue',{exact:true}).selectOption('target-venue');await apply(page);
  await expect(page.getByRole('alert')).toContainText(batch.resultUnknown);await page.getByRole('alert').getByRole('button',{name:ui.retry,exact:true}).click();await expect(page.getByRole('alert')).toHaveCount(0);expect(writes).toHaveLength(1);
  await expect(page.locator('.copy-batch .panel-head')).toContainText(batch.available);await page.locator('.copy-batch').getByRole('button',{name:batch.receive,exact:true}).click();await expect(page.locator('.copy-batch .panel-head')).toContainText(batch.applied);expect(writes).toHaveLength(2);expect(writes[0]).toEqual(writes[1]);
});

test('a removed target invalidates a preserved choice and cannot be submitted',async({page})=>{
  const {calls,prepared}=await setup(page);await page.route('**/api/copyOrganizationConfigurationBatch',route=>{calls.push({name:'copy',data:route.request().postDataJSON()});return route.fulfill({json:{status:'invalid_copy_reference'}});});
  await page.goto('/web/admin/organization-copy');await receive(page);await page.getByLabel('Original venue',{exact:true}).selectOption('target-venue');await apply(page);await expect(page.getByRole('alert')).toBeVisible();
  await page.route('**/api/prepareOrganizationConfigurationBatch',route=>{const value=prepared();value.editors[0].candidates.choices.venue=[];return route.fulfill({json:value});});
  await page.getByRole('alert').getByRole('button',{name:ui.retry,exact:true}).click();await expect(page.getByLabel('Original venue',{exact:true})).toHaveValue('');await expect(page.getByRole('button',{name:batch.apply,exact:true})).toBeDisabled();expect(calls.filter(call=>call.name==='copy')).toHaveLength(1);
});


test('duplicate failure identifies the blocked item and preserves the whole batch choices',async({page})=>{
  const {calls}=await setup(page);await page.route('**/api/copyOrganizationConfigurationBatch',route=>{calls.push({name:'copy',data:route.request().postDataJSON()});return route.fulfill({status:409,json:{status:'config_copy_duplicate',code:'config_copy_duplicate',copyItem:{kind:'hr.departments',name:'Department'}}});});
  await page.goto('/web/admin/organization-copy');await receive(page);await page.getByLabel('Original venue',{exact:true}).selectOption('target-venue');await apply(page);
  await expect(page.getByRole('alert')).toContainText('Department');await expect(page.getByRole('alert')).toContainText(ui.resources['hr.departments']);await expect(page.getByLabel('Original venue',{exact:true})).toHaveValue('target-venue');expect(calls.filter(call=>call.name==='copy')).toHaveLength(1);
});

test('batch categories and individual contents expand separately', async ({ page }) => {
  await setup(page); await page.goto('/web/admin/organization-copy'); await tab(page, 'outgoing');
  await page.getByRole('button', { name: batch.expand, exact: true }).click();
  await expect(page.locator('.copy-category-toggle')).toHaveCount(2);
  const actions = await page.locator('.copy-batch > .card-actions > button').evaluateAll(nodes => nodes.map(node => { const rect = node.getBoundingClientRect(); return { top: rect.top, width: rect.width }; }));
  expect(actions).toHaveLength(2); expect(Math.abs(actions[0].top - actions[1].top)).toBeLessThan(1); expect(Math.abs(actions[0].width - actions[1].width)).toBeLessThan(1);
  await expect(page.locator('.copy-configuration-toggle')).toHaveCount(0);
  await expect(page.locator('.copy-preview-section')).toHaveCount(0);
  const category = page.locator('.copy-category').first();
  await category.locator('.copy-category-toggle').click();
  await expect(category.locator('.copy-configuration-toggle')).toHaveCount(1);
  await expect(page.locator('.copy-preview-section')).toHaveCount(0);
  await category.locator('.copy-configuration-toggle').click();
  await expect(category.locator('.copy-configuration-detail')).toContainText('16:30');
  await expect(page.locator('.copy-category').nth(1).locator('.copy-configuration-toggle')).toHaveCount(0);
  await settleAnimations(page); await noOverflow(page);
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.screenshot({ path: test.info().outputPath('copy-layered-details.png'), fullPage: true, animations: 'disabled' });
  await category.locator('.copy-category-toggle').click();
  await expect(category.locator('.copy-configuration-detail')).toHaveCount(0);
  await expect(page.locator('.copy-recipient-status')).toContainText('Target organization A');
  await page.getByRole('button', { name: batch.collapse, exact: true }).click();
  await expect(page.locator('.copy-batch-contents')).toHaveCount(0);
});

test('sharing uses separate cards and a structured modal that preserves selection on cancel', async ({ page }) => {
  const { calls } = await setup(page); await page.goto('/web/admin/organization-copy');
  await page.locator('.copy-controls').getByRole('button', { name: batch.selectVisible, exact: true }).click();
  await page.getByRole('button', { name: batch.shareSelected, exact: true }).click();
  await expect(page.locator('.copy-composer > section.card')).toHaveCount(2);
  const areas = await page.locator('.copy-composer > section.card').evaluateAll(nodes => nodes.map(node => { const rect = node.getBoundingClientRect(); return { top: rect.top, bottom: rect.bottom }; }));
  expect(areas[1].top - areas[0].bottom).toBeGreaterThanOrEqual(8);
  await page.locator('.copy-recipients').getByRole('button', { name: batch.selectVisible, exact: true }).click();
  await page.getByRole('button', { name: batch.confirmShare, exact: true }).click();
  const dialog = page.getByRole('dialog', { name: batch.confirmShare, exact: true });
  await expect(dialog).toBeVisible();
  await expect(page.locator('.copy-composer')).toBeVisible();
  await expect(dialog.locator('.copy-confirmation-section')).toHaveCount(2);
  await expect(dialog.locator('.copy-confirmation-section').first().locator('.copy-content-row')).toHaveCount(3);
  await expect(dialog.locator('.copy-confirmation-section').last().locator('.copy-content-row')).toHaveCount(2);
  const footer = await dialog.locator('.dialog-footer').evaluate(node => {
    const rect = node.getBoundingClientRect(), style = getComputedStyle(node), actions = node.querySelector('.copy-actions').getBoundingClientRect();
    return { available: rect.width - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight), actions: actions.width };
  });
  expect(Math.abs(footer.available - footer.actions)).toBeLessThan(2);
  await expect(dialog).not.toContainText(batch.shareConfirm(3, 2));
  const position = await page.evaluate(() => window.scrollY);
  await settleAnimations(page); await noOverflow(page);
  await page.screenshot({ path: test.info().outputPath('copy-share-confirmation.png'), animations: 'disabled' });
  await confirm(page, ui.cancel); await expect(dialog).toHaveCount(0);
  expect(calls.filter(call => call.name === 'share')).toHaveLength(0);
  await expect(page.locator('.copy-recipients .copy-selection-selected')).toHaveCount(2);
  expect(Math.abs(await page.evaluate(() => window.scrollY) - position)).toBeLessThan(2);
  await page.getByRole('button', { name: batch.confirmShare, exact: true }).click();
  await confirm(page, batch.confirmShare);
  await expect.poll(() => calls.filter(call => call.name === 'share').length).toBe(1);
});

test('revoke modal separates configurations and recipients and keeps the list in place', async ({ page }) => {
  const { calls } = await setup(page); await page.goto('/web/admin/organization-copy'); await tab(page, 'outgoing');
  await page.getByRole('button', { name: text.revoke, exact: true }).click();
  const dialog = page.getByRole('dialog', { name: text.revoke, exact: true });
  await expect(dialog).toContainText(batch.revokeNotice);
  await expect(dialog.locator('.copy-confirmation-section')).toHaveCount(2);
  await expect(page.locator('.copy-batch')).toBeVisible();
  await settleAnimations(page); await noOverflow(page);
  await page.screenshot({ path: test.info().outputPath('copy-revoke-confirmation.png'), animations: 'disabled' });
  await page.keyboard.press('Escape'); await expect(dialog).toHaveCount(0);
  expect(calls.filter(call => call.name === 'revoke')).toHaveLength(0);
  await expect(page.getByRole('navigation').getByRole('button', { name: text.outgoing, exact: true })).toHaveAttribute('aria-current', 'page');
});

test('long confirmation scrolls its own body while footer remains reachable', async ({ page }) => {
  const targets = Array.from({ length: 24 }, (_, index) => ({ id: 'target-' + index, name: 'Recipient organization ' + index, state: 'available' }));
  const { calls } = await setup(page, { targetOrganizations: targets });
  await page.goto('/web/admin/organization-copy'); await tab(page, 'outgoing');
  await page.getByRole('button', { name: text.revoke, exact: true }).click();
  const dialog = page.getByRole('dialog'), body = dialog.locator('.dialog-body');
  await expect(dialog.locator('.copy-confirmation-section').last().locator('.copy-content-row')).toHaveCount(24);
  const backgroundScroll = await page.evaluate(() => window.scrollY);
  await body.evaluate(node => { node.scrollTop = node.scrollHeight; });
  const geometry = await dialog.evaluate(node => {
    const bodyNode = node.querySelector('.dialog-body'), footer = node.querySelector('.dialog-footer').getBoundingClientRect(), last = node.querySelector('.copy-confirmation-section:last-child .copy-content-row:last-child').getBoundingClientRect(), viewport = bodyNode.getBoundingClientRect();
    return { scroll: bodyNode.scrollTop, lastBottom: last.bottom, viewportBottom: viewport.bottom, footerTop: footer.top, footerBottom: footer.bottom };
  });
  expect(geometry.scroll).toBeGreaterThan(0); expect(geometry.lastBottom).toBeLessThanOrEqual(geometry.viewportBottom + 1);
  expect(geometry.footerTop).toBeGreaterThanOrEqual(0); expect(geometry.footerBottom).toBeLessThanOrEqual(page.viewportSize().height);
  expect(await page.evaluate(() => window.scrollY)).toBe(backgroundScroll);
  await confirm(page, ui.cancel); expect(calls.filter(call => call.name === 'revoke')).toHaveLength(0);
});
