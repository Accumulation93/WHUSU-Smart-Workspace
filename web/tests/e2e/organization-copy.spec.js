import { expect, test } from '@playwright/test';
import { mockApi } from './fixtures.js';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import ui from '../../src/locales/zh-CN/shared/authorization.js';
import personnelText from '../../src/locales/zh-CN/shared/personnelPicker.js';
import natureText from '../../src/locales/zh-CN/shared/identityNatureRelations.js';
import scoringText from '../../src/locales/zh-CN/shared/generated/subpackages/scoring/pages/admin/modules/templateBehavior.js';
import { describeConfiguration } from '../../src/shared/organizationCopyPresentation.js';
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
    return route.fulfill({ json: { status: 'success', items: data.tab === 'source' ? (options.sources || sources) : [record()], organizations: options.organizations || [{ id: 'target-a', name: 'Target organization A' }, { id: 'target-b', name: 'Target organization B' }], next: '', maxItems: options.maxItems || 100, maxTargets: options.maxTargets || 100 } });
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
test('organization copy hides empty navigation during first load and denied access but restores a usable empty tab on retry', async ({ page }) => {
  const { calls } = await setup(page);
  const nav = page.locator('.copy-page nav'), controls = page.locator('.copy-controls');
  let release;
  const gate = new Promise(resolve => { release = resolve; });
  const capabilities = [];
  await page.route('**/api/getCurrentAuthorizationAccess', async route => {
    await gate;
    await route.fulfill({ json: { status:'success', mode:'enforced', organizationId:'org-1', contextId:'ctx-admin',
      role:'admin', capabilities, grantedCapabilities:capabilities } });
  });
  await page.goto('/web/admin/organization-copy');
  await expect(page.locator('.copy-page')).toBeVisible();
  await expect(nav).toHaveCount(0);
  await expect(controls).toHaveCount(0);
  release();
  const alert = page.getByRole('alert');
  await expect(alert).toContainText(ui.forbidden);
  await expect(nav).toHaveCount(0);
  await expect(controls).toHaveCount(0);
  expect(calls).toHaveLength(0);
  capabilities.push('venue.purposes.receive');
  await page.route('**/api/getOrganizationConfigurationBatchWorkspace', route =>
    route.fulfill({json:{status:'success', items:[], organizations:[], next:''}}));
  await alert.getByRole('button',{name:ui.retry,exact:true}).click();
  await expect(page.getByRole('heading', { name: text.incoming, exact: true })).toBeVisible();
  await expect(nav).toHaveCount(0);
  await expect(controls).toBeVisible();
  await expect(page.getByText(text.emptyByTab.incoming,{exact:true})).toBeVisible();
});

async function tab(page, value) { await page.getByRole('navigation').getByRole('button', { name: text[value], exact: true }).click(); }
async function receive(page) { await tab(page, 'incoming'); await page.locator('.copy-batch').getByRole('button', { name: batch.receive, exact: true }).click(); }
async function confirm(page, label = text.confirmCopy) { await page.getByRole('dialog').getByRole('button', { name: label, exact: true }).click(); }
async function openOrganizations(page) { await page.getByRole('dialog').getByRole('button', { name: batch.recipients, exact: true }).click(); await expect(page.getByRole('dialog', { name: batch.recipients, exact: true })).toBeVisible(); }
async function chooseOrganizations(page, names = ['Target organization A']) { await openOrganizations(page); for (const name of names) await page.getByRole('dialog').getByRole('button', { name, exact: true }).click(); await confirm(page, personnelText.confirm); }
async function apply(page) { await page.getByRole('button', { name: batch.apply, exact: true }).click(); }
async function settleAnimations(page) { await page.evaluate(() => Promise.all(document.getAnimations().filter(animation => Number.isFinite(animation.effect?.getTiming().iterations)).map(animation => animation.finished.catch(() => {})))); }
async function noOverflow(page) { expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true); }
async function expandConfigurations(page) {
  for (const button of await page.locator('.copy-category-toggle').all()) await button.click();
  for (const button of await page.locator('.copy-configuration-toggle').all()) await button.click();
}

test('source tab exposes independent configuration details before sharing', async ({ page }) => {
  const { calls } = await setup(page);
  await page.goto('/web/admin/organization-copy');
  const cards = page.locator('.copy-source-item'), first = cards.first();
  await expect(cards).toHaveCount(3);
  await expect(page.locator('.copy-source-toggle')).toHaveCount(3);
  await expect(page.locator('.copy-source-detail')).toHaveCount(0);
  const toggle = first.locator('.copy-source-toggle'), choice = first.locator('.copy-source-choice');
  await expect(toggle).toHaveAttribute('aria-label', batch.expandConfiguration(sources[0].name));
  await toggle.click();
  await expect(toggle).toHaveAttribute('aria-expanded', 'true');
  await expect(toggle).toContainText(batch.collapse);
  await expect(first.locator('.copy-source-detail table')).toHaveCount(1);
  await expect(first.locator('.copy-source-detail')).toContainText(sources[0].name);
  await expect(choice).toHaveAttribute('aria-pressed', 'false');
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await first.locator('.copy-source-detail td').first().click();
  await expect(choice).toHaveAttribute('aria-pressed', 'false');
  await choice.click();
  await expect(choice).toHaveAttribute('aria-pressed', 'true');
  await expect(first).toHaveCSS('border-top-color', 'rgb(37, 99, 235)');
  await expect(first).toHaveClass(/selection-option-card-selected/);
  await expect(first).toHaveCSS('border-top-color','rgb(37, 99, 235)');
  await expect(first).toHaveCSS('background-image',/linear-gradient/);
  await expect(choice).toHaveCSS('background-color','rgba(0, 0, 0, 0)');
  expect(await choice.locator('strong').evaluate(node=>getComputedStyle(node).overflowWrap)).toBe('anywhere');
  await expect(toggle).toHaveAttribute('aria-expanded', 'true');
  await page.getByLabel(batch.searchSource).fill('Training');
  await expect(cards).toHaveCount(1);
  await page.getByLabel(batch.searchSource).fill('');
  await expect(toggle).toHaveAttribute('aria-expanded', 'true');
  await expect(choice).toHaveAttribute('aria-pressed', 'true');
  const metrics = await first.locator('.card-actions > button').evaluateAll(nodes => nodes.map(node => {
    const rect = node.getBoundingClientRect(), css = getComputedStyle(node);
    return { top: rect.top, height: rect.height, width: rect.width, compact: parseFloat(css.getPropertyValue('--ui-compact-height')), align: css.alignItems, justify: css.justifyContent };
  }));
  expect(Math.abs(metrics[0].top - metrics[1].top)).toBeLessThan(1);
  expect(Math.abs(metrics[0].height - metrics[1].height)).toBeLessThan(1);
  for (const metric of metrics) {
    expect(metric.height).toBeGreaterThanOrEqual(metric.compact); expect(metric.height).toBeLessThan(40);
    expect(metric.width).toBeGreaterThan(45); expect(metric.align).toBe('center'); expect(metric.justify).toBe('center');
  }
  const actionBounds = await first.locator('.card-actions').boundingBox();
  expect(metrics[0].width + metrics[1].width).toBeLessThan(actionBounds.width * .8);
  expect(await first.locator('.card-actions').evaluate(node => {
    const box = node.getBoundingClientRect(), last = node.lastElementChild.getBoundingClientRect();
    return Math.abs(box.right - parseFloat(getComputedStyle(node).paddingRight) - last.right);
  })).toBeLessThan(1);
  await settleAnimations(page); await noOverflow(page);
  await first.screenshot({ path: test.info().outputPath('source-configuration-expanded.png'), animations: 'disabled' });
  await first.getByRole('button', { name: batch.shareSingle, exact: true }).click();
  await expect(page.getByRole('dialog')).toBeVisible();
  await page.getByRole('dialog').getByRole('button', { name: ui.cancel, exact: true }).click();
  await expect(toggle).toHaveAttribute('aria-expanded', 'true');
  await toggle.click();
  await expect(toggle).toHaveAttribute('aria-expanded', 'false');
  await expect(choice).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('.copy-source-detail')).toHaveCount(0);
  expect(calls.filter(call => call.name !== 'workspace')).toEqual([]);
});

test('source tab renders long rule fields without expanding other configurations', async ({ page }) => {
  const rows = entries.map(item => ({ ...item, sourceRevision: 'a'.repeat(64) }));
  await setup(page, { sources: rows });
  await page.goto('/web/admin/organization-copy');
  const cards = page.locator('.copy-source-item');
  await cards.first().locator('.copy-source-toggle').click();
  await expect(cards.first().locator('table')).not.toHaveCount(0);
  await expect(cards.last().locator('table')).toHaveCount(0);
  await expect(cards.first().locator('.copy-source-detail')).toContainText('16:30');
  await cards.last().locator('.copy-source-toggle').click();
  await expect(cards.last().locator('.copy-source-detail')).toContainText('All items stay together');
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await settleAnimations(page); await noOverflow(page);
  await page.screenshot({ path: test.info().outputPath('source-configuration-tables.png'), fullPage: true, animations: 'disabled' });
  await tab(page, 'incoming'); await tab(page, 'source');
  await expect(page.locator('.copy-source-detail')).toHaveCount(0);
});

test('receiving keeps all contents and asks only for missing choices before one copy', async ({ page }) => {
  const { calls } = await setup(page); const errors = []; page.on('pageerror', error => errors.push(error.message));
  await page.goto('/web/admin/organization-copy'); await tab(page, 'incoming');
  const batchActions = page.locator('.copy-batch > .card-actions');
  expect(await batchActions.locator('button').evaluateAll(nodes => nodes.every(node => {
    const bounds = node.getBoundingClientRect();
    return bounds.height >= 26 && bounds.height < 40 && bounds.width < node.parentElement.clientWidth / 2;
  }))).toBe(true);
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
  if(action==='share'){await page.locator('.copy-source-choice').first().click();await page.getByRole('button',{name:batch.shareSelected,exact:true}).click();await chooseOrganizations(page);await confirm(page,batch.confirmShare);}
  if(action==='copy'){await receive(page);await page.getByLabel('Original venue',{exact:true}).selectOption('target-venue');await apply(page);}
  if(action==='revoke'){await tab(page,'outgoing');await page.getByRole('button',{name:text.revoke,exact:true}).click();await confirm(page,text.revoke);}
  await expect(page.getByRole('alert')).toContainText(batch.resultUnknown);await expect(page.getByRole('dialog')).toHaveCount(action === 'share' ? 1 : 0);await page.getByRole('alert').getByRole('button',{name:ui.retry,exact:true}).click();await expect(page.getByRole('alert')).toHaveCount(0);expect(writes).toHaveLength(1);
  if(action==='copy'){await expect(page.locator('.copy-batch .panel-head')).toContainText(batch.applied);await expect(page.getByRole('navigation').getByRole('button',{name:text.incoming,exact:true})).toHaveAttribute('aria-current','page');}
  if(action==='share'){await tab(page,'source');await expect(page.locator('.copy-composer')).toBeVisible();await expect(page.locator('.copy-selected-organizations')).toContainText('Target organization A');await openOrganizations(page);await expect(page.getByRole('button',{name:'Target organization A',exact:true})).toHaveAttribute('aria-pressed','true');}
  if(action==='revoke'){await expect(page.locator('.copy-batch .panel-head')).toContainText(batch.revoked);await expect(page.getByRole('button',{name:text.revoke,exact:true})).toHaveCount(0);}
});

test('group selection preserves hidden selections and shares once to multiple recipients', async ({ page }) => {
  const { calls } = await setup(page); await page.goto('/web/admin/organization-copy');
  await page.locator('.copy-source-group').first().getByRole('button', { name: batch.selectGroup, exact: true }).click();
  await page.getByLabel(batch.searchSource).fill('Department'); await page.locator('.copy-controls').getByRole('button', { name: batch.selectVisible, exact: true }).click();
  await expect(page.getByText(batch.selectedItems(3), { exact: true })).toBeVisible(); await page.getByRole('button', { name: batch.shareSelected, exact: true }).click();
  await openOrganizations(page); await page.getByLabel(batch.searchOrganizations).fill('A'); await page.getByRole('button', { name: 'Target organization A', exact: true }).click();
  await page.getByLabel(batch.searchOrganizations).fill('B'); await page.locator('.copy-organizations').getByRole('button', { name: personnelText.selectResults, exact: true }).click();
  await expect(page.getByRole('dialog')).toContainText(batch.selectedOrganizations(2)); await confirm(page, personnelText.confirm);
  await expect(page.getByRole('dialog')).toContainText(batch.itemCount(3)); await expect(page.locator('.copy-selected-organizations .copy-content-row')).toHaveCount(2);
  expect(calls.filter(call => call.name === 'share')).toHaveLength(0); await confirm(page, batch.confirmShare);
  await expect.poll(() => calls.filter(call => call.name === 'share').length).toBe(1);
  const data = calls.find(call => call.name === 'share').data; expect(data.items).toEqual(sources.map(item => ({ kind:item.kind,sourceRecordId:item.id,sourceRevision:item.sourceRevision }))); expect(data.targetOrganizationIds).toEqual(['target-a','target-b']); expect(data.requestId).toBeTruthy(); await noOverflow(page);
});

test('single shortcut leaves the existing multiselection intact when cancelled', async ({ page }) => {
  const { calls } = await setup(page); await page.goto('/web/admin/organization-copy'); await page.locator('.copy-source-choice').first().click();
  await page.locator('.copy-source-item').nth(2).getByRole('button', { name:batch.shareSingle,exact:true }).click(); await expect(page.locator('.copy-composer')).toContainText(batch.itemCount(1));
  await page.getByRole('button', { name:ui.cancel,exact:true }).click(); await expect(page.getByText(batch.selectedItems(1),{exact:true})).toBeVisible(); await expect(page.locator('.copy-source-choice').first()).toHaveAttribute('aria-pressed','true');
  await page.locator('.copy-source-item').nth(2).getByRole('button',{name:batch.shareSingle,exact:true}).click(); await chooseOrganizations(page); await confirm(page,batch.confirmShare);
  await expect.poll(()=>calls.filter(call=>call.name==='share').length).toBe(1); expect(calls.find(call=>call.name==='share').data.items).toHaveLength(1); expect(calls.find(call=>call.name==='share').data.items[0].sourceRecordId).toBe('source-c');
});

test('migrated formal roles share through the same single batch shortcut',async({page})=>{
  const role={id:'compat-rule-generated',kind:'authorization.schemes',name:'Migrated venue role',payload:{name:'Migrated venue role'},sourceRevision:'d'.repeat(64),compatibilityOnly:true};
  const {calls}=await setup(page,{sources:[role]}); await page.goto('/web/admin/organization-copy'); await page.getByRole('button',{name:batch.shareSingle,exact:true}).click();await chooseOrganizations(page);await confirm(page,batch.confirmShare);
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
  await page.locator('.copy-source-item').first().getByRole('button',{name:batch.shareSingle,exact:true}).click();await openOrganizations(page);await page.locator('.copy-organizations').getByRole('button',{name:batch.selectVisible,exact:true}).click();await confirm(page,personnelText.confirm);await confirm(page,batch.confirmShare);
  await expect(page.getByRole('alert')).toContainText(batch.organizationLimit(1));await expect(page.getByText(batch.selectedOrganizations(2),{exact:true})).toBeVisible();await expect(page.getByRole('dialog')).toHaveCount(1);expect(calls.filter(call=>call.name==='share')).toHaveLength(0);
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
  await page.locator('.copy-controls').getByRole('button',{name:batch.selectVisible,exact:true}).click();await page.getByRole('button',{name:batch.shareSelected,exact:true}).click();await openOrganizations(page);await page.locator('.copy-organizations').getByRole('button',{name:batch.selectVisible,exact:true}).click();await checkButtons();await settleAnimations(page); await page.screenshot({path:test.info().outputPath('copy-batch-recipients.png'),fullPage:true,animations:'disabled'});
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
  await expect(page.locator('.configuration-detail')).toHaveCount(0);
  const category = page.locator('.copy-category').first();
  await category.locator('.copy-category-toggle').click();
  await expect(category.locator('.copy-configuration-toggle')).toHaveCount(1);
  await expect(page.locator('.configuration-detail')).toHaveCount(0);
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

test('share entry and recipient drafts preserve the source list and its scroll through cancellation', async ({ page }) => {
  const longSources = Array.from({ length: 16 }, (_, index) => ({ ...sources[index % 3], id: 'source-' + index, name: 'Configuration ' + index }));
  const organizations = Array.from({ length: 24 }, (_, index) => ({ id: 'target-' + index, name: 'Recipient organization with a long descriptive name ' + index }));
  const { calls } = await setup(page, { sources: longSources, organizations }); await page.goto('/web/admin/organization-copy');
  await page.locator('.copy-source-choice').first().click(); await page.getByLabel(batch.searchSource).fill('Configuration');
  const entry = page.locator('.copy-source-item').last().getByRole('button', { name: batch.shareSingle, exact: true });
  await entry.scrollIntoViewIfNeeded(); await settleAnimations(page); const position = await page.evaluate(() => window.scrollY);
  await entry.click(); const dialog = page.getByRole('dialog'); await expect(dialog).toHaveCount(1); await expect(dialog).toHaveAccessibleName(text.share);
  await expect(page.locator('.copy-source-item')).toHaveCount(16); await expect(dialog.locator('.copy-confirmation-section')).toHaveCount(2);
  await expect(dialog.locator('.copy-configurations .copy-share-toggle')).toHaveCount(1); await expect(dialog.getByRole('button', { name: batch.confirmShare, exact: true })).toBeDisabled();
  expect(await page.evaluate(() => window.scrollY)).toBe(position);
  await settleAnimations(page); await page.screenshot({ path: test.info().outputPath('copy-share-editor.png'), animations: 'disabled' });
  await openOrganizations(page); await page.getByLabel(batch.searchOrganizations).fill('not-present'); await expect(dialog).toContainText(batch.emptyOrganizationSearch);
  await page.getByLabel(batch.searchOrganizations).fill(''); await dialog.getByRole('button', { name: organizations[0].name, exact: true }).click(); await page.keyboard.press('Escape');
  await expect(dialog).toHaveAccessibleName(text.share); await expect(dialog.locator('.copy-selected-organizations')).toHaveCount(0);
  await openOrganizations(page); await dialog.getByRole('button', { name: batch.selectVisible, exact: true }).click();
  const body = dialog.locator('.dialog-body'); await body.evaluate(node => { node.scrollTop = node.scrollHeight; });
  const last = await dialog.locator('.copy-selection').last().boundingBox(), boundary = await body.boundingBox();
  expect(last.y + last.height).toBeLessThanOrEqual(boundary.y + boundary.height + 1);
  expect(await page.evaluate(() => window.scrollY)).toBe(position);
  await settleAnimations(page); await page.screenshot({ path: test.info().outputPath('copy-organizations-bottom.png'), animations: 'disabled' });
  await confirm(page, personnelText.confirm); await expect(dialog.locator('.copy-selected-organizations .copy-content-row')).toHaveCount(24);
  await openOrganizations(page); await dialog.getByRole('button', { name: batch.clearSelection, exact: true }).click(); await confirm(page, ui.cancel);
  await expect(dialog.locator('.copy-selected-organizations .copy-content-row')).toHaveCount(24);
  await openOrganizations(page); await dialog.getByRole('button', { name: batch.clearSelection, exact: true }).click(); await confirm(page, personnelText.confirm);
  await expect(dialog.locator('.copy-selected-organizations')).toHaveCount(0); await expect(dialog.getByRole('button', { name: batch.confirmShare, exact: true })).toBeDisabled();
  await chooseOrganizations(page, [organizations[23].name]); await body.evaluate(node => { node.scrollTop = node.scrollHeight; });
  await settleAnimations(page); await noOverflow(page); await page.screenshot({ path: test.info().outputPath('copy-share-selected-bottom.png'), animations: 'disabled' });
  await confirm(page, ui.cancel); await expect(dialog).toHaveCount(0); expect(calls.filter(call => call.name === 'share')).toHaveLength(0);
  expect(Math.abs(await page.evaluate(() => window.scrollY) - position)).toBeLessThan(2);
  await expect(page.getByLabel(batch.searchSource)).toHaveValue('Configuration'); await expect(page.locator('.copy-source-choice').first()).toHaveAttribute('aria-pressed', 'true');
});

test('sharing and batch details use the same field tables with independent disclosure', async ({ page }) => {
  const payloads = [
    ['audit.templates', { name: 'Approval template', description: 'Instructions with a colon: stay in one value', references: [{ token: 'department-token', label: 'Operations Department' }], starterConditions: [{ conditionType: 'identity_scope', departmentScope: 'specific', specificDepartmentId: 'department-token', identityScope: 'all', workGroupScope: 'all' }], steps: [{ name: 'Review', actionType: 'either', allowApproverDesignation: false, conditions: [{ conditionType: 'submitter' }] }] }],
    ['scoring.templates', { name: 'Rating template', questions: [{ question: 'A detailed rating question with a long descriptive sentence for narrow screens', scoreLabel: 'Evaluation guidance', minValue: 0, startValue: 5, maxValue: 10, stepValue: 0.5 }] }],
    ['venue.activityRules', entries[0].payload],
    ['authorization.schemes', { name: 'Permission role', capabilities: ['venue.bookings.read', 'venue.bookings.create'] }],
    ['hr.identities', { name: 'Identity', natureReferences: [{ id: 'private-nature-id', name: 'Working role nature' }] }]
  ];
  const rows = payloads.map(([kind, payload], index) => ({ id: 'detail-' + index, kind, name: payload.name, payload, sourceRevision: 'a'.repeat(64) }));
  const { calls } = await setup(page, { sources: rows, entries: rows });
  await page.goto('/web/admin/organization-copy'); await page.locator('.copy-controls').getByRole('button', { name: batch.selectVisible, exact: true }).click();
  await page.getByRole('button', { name: batch.shareSelected, exact: true }).click();
  const dialog = page.getByRole('dialog'); await expect(dialog.locator('.copy-share-toggle')).toHaveCount(5);
  await expect(dialog.locator('.configuration-fields')).toHaveCount(0);
  const first = dialog.locator('.copy-share-item').first(); await first.locator('.copy-share-toggle').click();
  await expect(first.locator('table').first()).toBeVisible(); await expect(first).toContainText('Operations Department');
  await expect(dialog.locator('.copy-share-item').nth(1).locator('table')).toHaveCount(0);
  await expect(first).not.toContainText('department-token');
  await settleAnimations(page); await page.screenshot({ path: test.info().outputPath('configuration-approval-table.png'), animations: 'disabled' });
  for (const item of await dialog.locator('.copy-share-item').all()) {
    const toggle = item.locator('.copy-share-toggle');
    if (await toggle.getAttribute('aria-expanded') !== 'true') await toggle.click();
  }
  await expect(dialog.locator('.copy-share-item').nth(1)).toContainText('0.5');
  await expect(dialog.locator('.copy-share-item').nth(4)).toContainText('Working role nature');
  await expect(dialog).not.toContainText('private-nature-id');
  expect(await dialog.locator('table tr').evaluateAll(nodes => nodes.every(row => row.querySelector('th') && row.querySelector('td')))).toBe(true);
  expect(await dialog.locator('table').evaluateAll(nodes => nodes.every(node => node.scrollWidth <= node.clientWidth + 1))).toBe(true);
  await dialog.locator('.copy-share-item').nth(1).scrollIntoViewIfNeeded(); await settleAnimations(page);
  await page.screenshot({ path: test.info().outputPath('configuration-scoring-table.png'), animations: 'disabled' });
  await chooseOrganizations(page); await expect(dialog.locator('.copy-share-toggle').first()).toHaveAttribute('aria-expanded', 'true');
  const body = dialog.locator('.dialog-body'); await body.evaluate(node => { node.scrollTop = node.scrollHeight; });
  const last = await dialog.locator('.copy-recipients').boundingBox(), boundary = await body.boundingBox();
  expect(last.y + last.height).toBeLessThanOrEqual(boundary.y + boundary.height + 1);
  await noOverflow(page); await page.screenshot({ path: test.info().outputPath('configuration-expanded-bottom.png'), animations: 'disabled' });
  await confirm(page, ui.cancel); expect(calls.filter(call => call.name === 'share')).toHaveLength(0);
  await tab(page, 'outgoing'); await page.getByRole('button', { name: batch.expand, exact: true }).click(); await expandConfigurations(page);
  await expect(page.locator('.copy-batch .configuration-fields').first()).toBeVisible();
  await expect(page.locator('.copy-batch')).toContainText('Working role nature'); await noOverflow(page);
  await page.screenshot({ path: test.info().outputPath('configuration-batch-tables.png'), fullPage: true, animations: 'disabled' });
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

for (const result of ['internal_error', 'config_copy_conflict']) test('share handles explicit business rejection and unknown HTTP200 result: ' + result, async ({ page }) => {
  const { calls } = await setup(page); const writes = []; let succeed = false;
  await page.route('**/api/shareOrganizationConfigurationBatch', route => {
    writes.push(route.request().postDataJSON());
    return route.fulfill({ json: { status: succeed ? 'success' : result } });
  });
  await page.goto('/web/admin/organization-copy'); await page.locator('.copy-source-item').first().getByRole('button', { name: batch.shareSingle, exact: true }).click();
  await chooseOrganizations(page); await confirm(page, batch.confirmShare); await expect(page.getByRole('dialog').getByRole('alert')).toBeVisible(); expect(writes).toHaveLength(1);
  if (result === 'internal_error') {
    await expect(page.getByRole('dialog').getByRole('button', { name: batch.confirmShare, exact: true })).toBeDisabled();
    await expect(page.locator('.copy-organization-field')).toBeDisabled();
    await page.getByRole('dialog').getByRole('alert').getByRole('button', { name: ui.retry, exact: true }).click();
    await expect(page.getByRole('dialog')).toHaveCount(0); expect(writes).toHaveLength(1);
    await expect.poll(() => calls.some(call => call.name === 'workspace' && call.data.tab === 'outgoing')).toBe(true);
    await expect(page.locator('.copy-batch')).toHaveCount(1);
    await tab(page, 'source'); await expect(page.locator('.copy-selected-organizations')).toContainText('Target organization A');
  } else {
    await expect(page.getByRole('dialog').getByRole('button', { name: batch.confirmShare, exact: true })).toBeEnabled();
    await expect(page.locator('.copy-organization-field')).toBeEnabled();
    await expect(page.getByRole('dialog').getByRole('alert').getByRole('button', { name: ui.retry, exact: true })).toHaveCount(0);
  }
  succeed = true; await confirm(page, batch.confirmShare); await expect(page.getByRole('dialog')).toHaveCount(0);
  expect(writes).toHaveLength(2); expect(writes[0]).toEqual(writes[1]);
  await expect(page.getByRole('navigation').getByRole('button', { name: text.outgoing, exact: true })).toHaveAttribute('aria-current', 'page');
});

const nativeRoot = fileURLToPath(new URL('../../../', import.meta.url));
function copyNativeCss(file, width) {
  return fs.readFileSync(path.join(nativeRoot, file), 'utf8').replace(/@import\s+['"]([^'"]+)['"];?/g, (_, target) => copyNativeCss(path.join(path.dirname(file), target), width))
    .replace(/(-?\d+(?:\.\d+)?)rpx\b/g, (_, value) => `${Number(value) * width / 750}px`);
}

test('native source cards keep disclosure and share controls complete at every width', async ({ page }, testInfo) => {
  const width = page.viewportSize().width, base = 'miniprogram/subpackages/org/pages/organizationCopy/organizationCopy';
  const css = copyNativeCss('miniprogram/app.wxss', width) + copyNativeCss(base + '.wxss', width);
  const card = selected => `<view class="copy-source-item ${selected ? 'copy-source-item-selected' : ''}"><view class="selection-option-card copy-source-choice ${selected ? 'selection-option-card-selected' : ''}"><view class="copy-summary-title">Configuration with a long name</view></view><view class="inline-actions list-actions-below card-actions copy-source-actions"><view class="link" role="button"><text>${selected ? batch.collapse : text.open}</text><view class="copy-share-chevron">›</view></view><view class="link" role="button">${batch.shareSingle}</view></view></view>`;
  await page.setContent(`<meta name="viewport" content="width=device-width,initial-scale=1"><style>body{margin:0}page,view{display:block}button{font:inherit}${css}</style><page><view class="page permission-page copy-page"><view class="permission-card copy-stack"><view class="copy-selection-grid copy-source-grid">${card(false)}${card(true)}${card(false)}</view></view></view></page>`);
  expect(await page.evaluate(() => innerWidth)).toBe(width);
  for (const row of await page.locator('.copy-source-actions').all()) {
    const metrics = await row.getByRole('button').evaluateAll(nodes => nodes.map(node => {
      const rect = node.getBoundingClientRect(), css = getComputedStyle(node);
      return { top: rect.top, height: rect.height, width: rect.width, complete: node.scrollWidth <= node.clientWidth + 1, align: css.alignItems, justify: css.justifyContent };
    }));
    expect(Math.abs(metrics[0].top - metrics[1].top)).toBeLessThan(1);
    expect(Math.abs(metrics[0].height - metrics[1].height)).toBeLessThan(1);
    for (const metric of metrics) {
      expect(metric.height).toBeGreaterThanOrEqual(26); expect(metric.height).toBeLessThan(40);
      expect(metric.width).toBeGreaterThan(45); expect(metric.complete).toBe(true);
      expect(metric.align).toBe('center'); expect(metric.justify).toBe('center');
    }
    expect(await row.evaluate(node => {
      const box = node.getBoundingClientRect(), last = node.lastElementChild.getBoundingClientRect();
      return Math.abs(box.right - parseFloat(getComputedStyle(node).paddingRight) - last.right);
    })).toBeLessThan(1);
    expect(metrics[0].width + metrics[1].width).toBeLessThan((await row.boundingBox()).width * .85);
  }
  const selected = page.locator('.copy-source-item-selected');
  await expect(selected).toHaveCSS('border-top-color', 'rgb(59, 130, 246)');
  expect(await selected.evaluate(node => getComputedStyle(node).backgroundImage)).toContain('219, 234, 254');
  await expect(selected.locator('.copy-source-choice')).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');
  await expect(selected.locator('.copy-source-choice')).toHaveCSS('border-top-width', '0px');
  await noOverflow(page);
  await page.screenshot({ path: testInfo.outputPath('native-source-disclosures.png'), fullPage: true, animations: 'disabled' });
});

test('native configuration field tables keep labels, long values and tags complete', async ({ page }, testInfo) => {
  const width = page.viewportSize().width, base = 'miniprogram/subpackages/org/components/configuration-detail/configuration-detail';
  const template = fs.readFileSync(path.join(nativeRoot, base + '.wxml'), 'utf8');
  expect(template).toContain('role="table"'); expect(template).toContain('row.values'); expect(template).not.toContain('section.lines');
  const css = copyNativeCss('miniprogram/app.wxss', width) + copyNativeCss(base + '.wxss', width);
  const preview = describeConfiguration('audit.templates', { name: 'Approval', references: [{ token: 'private-id', label: 'Operations Department With LongUnbrokenReferenceNameForOverflowTesting' }], starterConditions: [{ conditionType: 'identity_scope', departmentScope: 'specific', specificDepartmentId: 'private-id', identityScope: 'all', workGroupScope: 'all' }], steps: [{ name: 'Review', actionType: 'either', allowApproverDesignation: false, conditions: [{ conditionType: 'submitter' }] }] }, ui, { nature: natureText, scoring: scoringText });
  const escape = value => String(value).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;');
  const table = (rows, label) => `<view role="table" aria-label="${escape(label)}" class="configuration-fields">${rows.map(row => `<view role="row" class="configuration-field-row"><view role="rowheader" class="configuration-field-label">${escape(row.label)}</view><view role="cell" class="configuration-field-value"><view class="${row.kind === 'status' ? 'configuration-tags' : 'configuration-values'}">${row.values.map(value => `<text class="${row.kind === 'status' ? 'configuration-tag' : 'configuration-value'}">${escape(value)}</text>`).join('')}</view></view></view>`).join('')}</view>`;
  const content = preview.sections.map(section => `<view class="configuration-detail-block"><view class="configuration-detail-heading">${escape(section.title)}</view>${section.rows.length ? table(section.rows, section.title) : ''}${section.groups.map(group => `<view class="configuration-detail-caption">${escape(group.title)}</view>${table(group.rows, group.title)}`).join('')}</view>`).join('');
  await page.setContent(`<meta name="viewport" content="width=device-width,initial-scale=1"><style>body{margin:0}page,view{display:block}${css}</style><page><view class="configuration-detail configuration-detail-compact">${content}</view></page>`);
  await expect(page.getByRole('table').first()).toBeVisible(); await expect(page.locator('.configuration-tag').first()).toBeVisible();
  expect(await page.locator('.configuration-field-row').evaluateAll(nodes => nodes.every(node => { const label = node.children[0].getBoundingClientRect(), value = node.children[1].getBoundingClientRect(); return Math.abs(label.top - value.top) < 1 && value.left >= label.right - 1 && node.scrollWidth <= node.clientWidth + 1; }))).toBe(true);
  expect(await page.locator('.configuration-field-label,.configuration-field-value,.configuration-tag').evaluateAll(nodes => nodes.every(node => node.scrollWidth <= node.clientWidth + 1))).toBe(true);
  await expect(page.locator('body')).not.toContainText('private-id'); await noOverflow(page);
  await page.screenshot({ path: testInfo.outputPath('native-configuration-table.png'), fullPage: true, animations: 'disabled' });
});
test('native copy dialogs project complete fields, selected cards and reachable bottom controls', async ({ page }, testInfo) => {
  const width = page.viewportSize().width, base = 'miniprogram/subpackages/org/pages/organizationCopy/organizationCopy';
  const template = fs.readFileSync(path.join(nativeRoot, base + '.wxml'), 'utf8');
  expect(template).toContain('copy-confirmation copy-share-dialog');
  expect(template).toContain('button-row ui-action-pair ui-dialog-footer');
  expect(template).toContain('<scoring-object-picker visible="{{organizationPicker}}"');
  expect(template).toContain('bindcancel="cancelOrganizations" bindconfirm="confirmOrganizations"');
  const objectPicker = 'miniprogram/components/scoring-object-picker/scoring-object-picker';
  expect(fs.readFileSync(path.join(nativeRoot, objectPicker + '.wxml'), 'utf8')).toContain('../personnel-picker/personnel-picker.wxml');
  const shared = fs.readFileSync(path.join(nativeRoot,'miniprogram/components/personnel-picker/personnel-picker.wxml'),'utf8');
  for (const hook of ['localeCopy.confirm','personnel-picker-footer button-row ui-action-pair ui-dialog-footer','object-picker-grid','personnel-picker-option-list']) expect(shared).toContain(hook);
  const css = copyNativeCss('miniprogram/app.wxss', width) + copyNativeCss(base + '.wxss', width);
  for (const state of ['empty', 'selected', 'organizations']) {
    const organizations = state === 'organizations';
    const records = Array.from({length: organizations ? 24 : 3}, (_, index) => organizations
      ? `<view class="ui-choice-row is-selected personnel-picker-card selection-option-card personnel-picker-card-selected object-picker-card"><view class="personnel-picker-card-content"><view class="personnel-picker-main"><view class="personnel-picker-name">Recipient organization with a long descriptive name ${index}</view></view></view></view>`
      : `<view class="copy-record"><view class="copy-summary-title">Configuration ${index}</view><view class="authorization-chip">${ui.resources['venue.purposes']}</view></view>`).join('');
    const content = organizations
      ? `<view class="personnel-picker-section personnel-picker-selection-summary ui-dialog-list-panel"><view class="personnel-picker-section-head personnel-picker-selected-head"><text class="personnel-picker-count object-picker-count">${batch.selectedOrganizations(24)}</text><text class="personnel-picker-expand link">${batch.clearSelection}</text><text class="personnel-picker-expand link">${personnelText.expandSelected}</text></view></view>
        <view class="personnel-picker-toolbar ui-dialog-toolbar ui-list-filter ui-list-filter-stack"><view class="ui-list-filter-search"><input class="ui-list-filter-input" placeholder="${batch.searchOrganizations}"></view></view>
        <view class="personnel-picker-section ui-dialog-list-panel"><view class="object-picker-actions button-row ui-action-pair"><button class="secondary-btn">${batch.selectVisible}</button><button class="secondary-btn">${batch.clearVisible}</button></view>
        <scroll-view class="personnel-picker-list personnel-picker-option-list ui-dialog-scroll--pane ui-dialog-selection-options"><view class="object-picker-grid">${records}</view><view class="scroll-tail-space"></view></scroll-view></view>`
      : `<view class="ui-dialog-section copy-stack copy-share-configurations"><view class="copy-summary-title">${batch.configurations}</view><view class="copy-record-list">${records}</view></view><view class="ui-dialog-section copy-stack copy-share-recipients"><view class="copy-summary-title">${batch.recipients}</view><view class="picker-display ui-field-control"><text>${state === 'empty' ? text.choose : batch.selectedOrganizations(2)}</text><span>›</span></view>${state === 'selected' ? '<view class="copy-record-list"><view class="copy-record"><view class="copy-summary-title">Recipient organization with a long descriptive name A</view></view><view class="copy-record"><view class="copy-summary-title">Recipient organization B</view></view></view>' : ''}</view>`;
    const surfaceCss = organizations ? copyNativeCss('miniprogram/app.wxss',width) + copyNativeCss(objectPicker + '.wxss',width) : css;
    await page.setContent(`<meta name="viewport" content="width=device-width,initial-scale=1"><style>body{margin:0}page,view,scroll-view{display:block}scroll-view{overflow-y:auto}button,input{font:inherit}${surfaceCss}*{animation:none!important;transition:none!important}</style><page>
      <view class="ui-overlay ${organizations ? 'personnel-picker-overlay' : 'copy-confirmation copy-share-dialog'}">
        <view class="ui-overlay-blocker"></view>
        <view class="popup-card ui-dialog-shell ui-dialog-shell--complex ui-dialog-shell--grid ${organizations ? 'personnel-picker-shell' : ''}">
          <view class="ui-dialog-header ${organizations ? 'personnel-picker-header popup-header' : ''}"><view class="ui-dialog-title">${organizations ? batch.recipients : text.share}</view></view>
          <scroll-view class="ui-dialog-body ui-dialog-content ui-dialog-content--stack ui-dialog-scroll--fill ui-dialog-scroll--natural ${organizations ? 'personnel-picker-body' : ''}"><view class="ui-dialog-scroll-content ${organizations ? 'personnel-picker-stack ui-dialog-stack' : ''}">${content}</view></scroll-view>
          <view class="button-row ui-action-pair ui-dialog-footer ${organizations ? 'personnel-picker-footer' : ''}">${organizations ? '<view class="object-picker-feedback"></view>' : ''}<button class="secondary-btn">${ui.cancel}</button><button class="primary-btn">${organizations ? personnelText.confirm : batch.confirmShare}</button></view>
        </view>
      </view></page>`);
    expect(await page.evaluate(() => innerWidth)).toBe(width);
    const body = page.locator('.ui-dialog-body'); await body.evaluate(node => { node.scrollTop = node.scrollHeight; });
    const last = organizations ? page.locator('.selection-option-card').last() : page.locator('.copy-share-recipients');
    if (organizations) {
      const list = page.locator('.personnel-picker-option-list');
      await list.evaluate(node => { node.scrollTop = node.scrollHeight; });
      const current = await last.boundingBox(), pane = await list.boundingBox();
      expect(current.y + current.height).toBeLessThanOrEqual(pane.y + pane.height + 1);
    }
    const bounds = await last.boundingBox(), viewport = await body.boundingBox();
    expect(bounds.y + bounds.height).toBeLessThanOrEqual(viewport.y + viewport.height + 1);
    const footer = await page.locator('.ui-dialog-footer').boundingBox(); expect(footer.y + footer.height).toBeLessThanOrEqual(page.viewportSize().height);
    const actions = await page.locator('.ui-dialog-footer > button').evaluateAll(nodes => nodes.map(node => { const rect = node.getBoundingClientRect(); return { x: rect.x, y: rect.y, width: rect.width, height: rect.height }; }));
    expect(actions).toHaveLength(2); expect(Math.abs(actions[0].y - actions[1].y)).toBeLessThan(1); expect(actions[1].x).toBeGreaterThan(actions[0].x + actions[0].width); expect(Math.abs(actions[0].width - actions[1].width)).toBeLessThan(1);
    for (const button of await page.locator('.ui-dialog-footer button').all()) {
      const metrics = await button.evaluate(node => { const css = getComputedStyle(node), rect = node.getBoundingClientRect(); return { align: css.alignItems, justify: css.justifyContent, height: rect.height, complete: node.scrollWidth <= node.clientWidth + 1 }; });
      expect(metrics.align).toBe('center'); expect(metrics.justify).toBe('center'); expect(metrics.height).toBeGreaterThanOrEqual(40); expect(metrics.height).toBeLessThan(80); expect(metrics.complete).toBe(true);
    }
    if (organizations) {
      const compact = page.locator('.selection-option-card').first();
      await expect(compact).toHaveCSS('border-top-color', 'rgba(0, 0, 0, 0)');
      await expect(compact).toHaveCSS('background-image', /linear-gradient/);
      await expect(compact).toHaveCSS('box-shadow', /inset/);
      await expect(compact).toHaveCSS('font-weight', '700');
      const columns = await page.locator('.object-picker-grid').evaluate(node => getComputedStyle(node).gridTemplateColumns.split(' ').length); expect(columns).toBe(width < 520 ? 2 : width < 900 ? 3 : 4);
    } else {
      const field = page.locator('.picker-display'); await expect(field).toBeVisible(); expect(await field.evaluate(node => node.scrollWidth <= node.clientWidth + 1 && node.getBoundingClientRect().height >= 40)).toBe(true);
    }
    await noOverflow(page); await page.screenshot({ path: testInfo.outputPath('native-copy-' + state + '.png'), animations: 'disabled' });
  }
});

function copyScopeFixture() {
  const references = [{ token: 'venue', kind: 'venue', label: 'Source venue' },
    { token: 'department', kind: 'department', label: 'Source department' },
    { token: 'group', kind: 'workGroup', label: 'Source group' }];
  const item = { id: 'booking', kind: 'venue.bookingRules', name: 'Booking', payload: {
    name: 'Booking', ruleType: 'admin', sortOrder: 1, references, venueReference: 'venue',
    departmentReference: 'department', workGroupReference: 'group'
  } };
  const department = [{ id: 'a', name: 'Department A' }, { id: 'b', name: 'Department B' }];
  const workGroup = department.map(row => ({ id: 'g-' + row.id, name: 'Staff · ' + row.name,
    workGroupName: 'Staff', departmentName: row.name, departmentId: row.id }));
  const candidates = { references, choices: { venue: [{ id: 'target', name: 'Target venue' }], department, workGroup } };
  return { item, candidates };
}

test('copy work group picker follows the mapped department and keeps distinct same-name groups', async ({ page }) => {
  const { item, candidates } = copyScopeFixture();
  const { calls } = await setup(page, { entries: [item], candidates: { [item.id]: candidates } });
  await page.goto('/web/admin/organization-copy');
  await receive(page);
  await page.getByLabel('Source venue', { exact: true }).selectOption('target');
  const dialog = page.getByRole('dialog');
  const choices = dialog.locator('.dictionary-option');
  const department = page.getByRole('button', { name: 'Source department', exact: true });
  const group = page.getByRole('button', { name: 'Source group', exact: true });
  const save = () => dialog.locator('.selection-actions .btn-primary').click();
  await group.click();
  await expect(choices).toHaveCount(2);
  await expect(choices.nth(0)).toContainText('Department A');
  await expect(choices.nth(1)).toContainText('Department B');
  await noOverflow(page);
  await choices.nth(1).click(); await save();
  await department.click(); await choices.first().click(); await save();
  await expect(group).toHaveText(text.chooseTargetOption);
  await group.click();
  await expect(choices).toHaveCount(1);
  await expect(choices.first().locator('.list-row-title')).toHaveText('Staff');
  await expect(dialog.locator('.selection-filter select')).toHaveValue('a');
  await expect(dialog.locator('.selection-filter select option:checked')).toHaveText('Department A');
  await choices.first().click(); await save();
  await expect(group.locator('.chip')).toHaveText('Department A');
  await noOverflow(page);
  await department.click();
  await dialog.getByRole('button', { name: personnelText.cancelSelection, exact: true }).click();
  await group.click();
  await expect(choices.first()).toHaveAttribute('aria-pressed', 'true');
  await choices.first().click(); await save();
  await expect(group).toHaveText(text.chooseTargetOption);
  await department.click(); await choices.first().click(); await save();
  await group.click();
  await expect(choices).toHaveCount(2);
  await choices.nth(1).click(); await save();
  await department.click(); await choices.nth(1).click(); await save();
  await apply(page);
  await expect.poll(() => calls.filter(row => row.name === 'copy').length).toBe(1);
  expect(calls.find(row => row.name === 'copy').data.items).toEqual([
    { itemId: item.id, references: { venue: 'target', department: 'b', group: 'g-b' } }
  ]);
});

test('copy inherits the mapped department in a mixed group directory without losing a legacy choice', async ({ page }, info) => {
  const { item, candidates } = copyScopeFixture();
  candidates.choices.department.push({ id:'c', name:'Department C' });
  candidates.choices.workGroup.push({ id: 'old', name: 'Earlier group' });
  const { calls } = await setup(page, { entries: [item], candidates: { [item.id]: candidates } });
  await page.goto('/web/admin/organization-copy');
  await receive(page);
  await page.getByLabel('Source venue', { exact: true }).selectOption('target');
  const dialog = page.getByRole('dialog');
  const choices = dialog.locator('.dictionary-option');
  const department = page.getByRole('button', { name: 'Source department', exact: true });
  const group = page.getByRole('button', { name: 'Source group', exact: true });
  const filter = dialog.locator('.selection-filter select');
  const save = () => dialog.locator('.selection-actions .btn-primary').click();
  await group.click();
  await choices.filter({ hasText: 'Earlier group' }).click();
  await save();
  for (const [index, id] of [[0, 'a'], [2, 'c'], [1, 'b']]) {
    await department.click();
    await choices.nth(index).click();
    await save();
    await group.click();
    await expect(dialog).toBeVisible();
    await page.screenshot({ path: info.outputPath('mapped-' + id + '.png'), animations: 'disabled', scale:'css' });
    await expect(filter).toHaveValue(id);
    await expect(choices).toHaveCount(id === 'c' ? 0 : 1);
    await expect(filter.locator('option:checked')).toHaveText('Department ' + id.toUpperCase());
    if (id !== 'c') await expect(choices.locator('.list-row-title')).toHaveText('Staff');
    await filter.selectOption('');
    await expect(choices).toHaveCount(id === 'c' ? 1 : 2);
    if (id !== 'c') await expect(choices.locator('.chip-blue')).toHaveText('Department ' + id.toUpperCase());
    await expect(choices.filter({ hasText: 'Earlier group' })).toHaveAttribute('aria-pressed', 'true');
    await page.screenshot({ path: info.outputPath('cleared-' + id + '.png'), animations: 'disabled', scale:'css' });
    await filter.selectOption(id);
    await save();
    await expect(group).toHaveText('Earlier group');
  }
  await apply(page);
  await expect.poll(() => calls.filter(row => row.name === 'copy').length).toBe(1);
  expect(calls.find(row => row.name === 'copy').data.items[0].references).toEqual({ venue:'target', department:'b', group:'old' });
});

test('copy keeps the selected work group from legacy combined labels without inferring department IDs', async ({ page }) => {
  const { item, candidates } = copyScopeFixture();
  candidates.choices.workGroup = candidates.choices.workGroup.map(({ id, name }) => ({ id, name }));
  const { calls } = await setup(page, { entries: [item], candidates: { [item.id]: candidates } });
  await page.goto('/web/admin/organization-copy');
  await receive(page);
  await page.getByLabel('Source venue', { exact: true }).selectOption('target');
  const dialog = page.getByRole('dialog');
  const choose = async label => {
    await page.getByRole('button', { name: label, exact: true }).click();
    await expect(dialog.locator('.dictionary-option')).toHaveCount(2);
    await dialog.locator('.dictionary-option').nth(1).click();
    await dialog.locator('.selection-actions .btn-primary').click();
  };
  await choose('Source group');
  await choose('Source department');
  await expect(page.getByRole('button', { name: 'Source group', exact: true })).toHaveText('Staff · Department B');
  await apply(page);
  await expect.poll(() => calls.filter(row => row.name === 'copy').length).toBe(1);
  expect(calls.find(row => row.name === 'copy').data.items[0].references.group).toBe('g-b');
});

test('copy target roles and groups remain distinct through department changes', async ({ page }, testInfo) => {
  const { item, candidates } = copyScopeFixture();
  item.name = ui.resources[item.kind];
  const dep = '学习部';
  const group = '学生事务综合管理与教学活动组织联络组';
  candidates.choices.department[0].name = dep;
  const raw = dep + ' · ' + group;
  const names = [raw, group];
  const people = names.map((value, index) => ({ id: 'a' + index, assignmentId: 'a' + index,
    assignmentNatureName: index ? '兼职' : '专职',
    name: '李同学', identityCategoryName: '职委', departmentId: 'a', departmentName: dep,
    workGroupId: 'g' + index, workGroupName: value, assignmentLabel: ['职委', dep, value].join(' · ') }));
  candidates.choices.workGroup = people.map(row => ({ id: row.workGroupId, name: row.workGroupName + ' · ' + dep,
    departmentId: 'a', departmentName: dep, workGroupName: row.workGroupName })).concat(candidates.choices.workGroup[1]);
  candidates.choices.department.push({ id: 'batch:c', name: '文体部', batchItemId: 'c' });
  candidates.references.push({ kind: 'person', token: 'person', label: 'Source person' },
    { kind: 'assignments', token: 'assignment', label: 'Source assignment' });
  candidates.assignments = people;
  candidates.people = [{ id: 'p', name: people[0].name, assignments: people }];
  const { calls } = await setup(page, { entries: [item], candidates: { [item.id]: candidates } });
  await page.goto('/web/admin/organization-copy');
  await receive(page);
  await expect(page.locator('.copy-detail-item .panel-head')).toHaveText(item.name);
  await page.getByLabel('Source venue', { exact: true }).selectOption('target');
  const dialog = page.getByRole('dialog');
  const fields = page.locator('.copy-detail-item button');
  const select = async (index, n = 0) => {
    await fields.nth(index).click();
    if (index === 2) {
      await dialog.getByRole('combobox', {name:natureText.nature, exact:true}).selectOption('兼职');
      await expect(dialog.locator('.personnel-option .chip-orange')).toHaveText(['专职', '兼职']);
    }
    await dialog.locator('.personnel-option,.dictionary-option').nth(n).click();
    await dialog.locator('.selection-actions .btn-primary').click();
  };
  await select(2);
  await select(3);
  await select(0, 2);
  await expect(fields.first()).toContainText(batch.batchReference);
  await page.locator('.copy-detail-item').screenshot({path:testInfo.outputPath('batch.png')});
  await select(0);
  await fields.nth(1).click();
  const options = dialog.locator('.dictionary-option');
  await expect(options).toHaveCount(2);
  const distinct = personnelText.groupWithDepartment(group, '');
  await expect(options.first()).toContainText(distinct);
  await expect(options.last()).not.toContainText(distinct);
  await expect(dialog.locator('.selection-filter select')).toHaveValue('a');
  await dialog.screenshot({path:testInfo.outputPath('choices.png')});
  await options.first().click();
  await dialog.locator('.selection-actions .btn-primary').click();
  await page.locator('.copy-detail-item').screenshot({path:testInfo.outputPath('selected.png')});
  await expect(fields.nth(1)).toContainText(distinct);
  await expect(fields.nth(2).locator('.assignment-tags .chip-green')).toHaveText([distinct, group]);
  await expect(fields.nth(2).locator('.assignment-tags .chip-orange')).toHaveText(['专职', '兼职']);
  await expect(fields.nth(3).locator('.assignment-tags .chip-orange')).toHaveText('专职');
  await expect(fields.nth(3).locator('.assignment-tags .chip-green')).toHaveText([distinct]);
  await expect(fields.nth(3)).not.toContainText(raw);
  await select(0, 1);
  await expect(fields.nth(1)).toHaveText(text.chooseTargetOption);
  await select(1);
  await noOverflow(page);
  await apply(page);
  await expect.poll(() => calls.filter(row => row.name === 'copy').length).toBe(1);
  expect(calls.find(row => row.name === 'copy').data.items[0].references).toEqual({
    venue: 'target', department: 'b', group: 'g-b', person: 'p', assignment: 'a0'
  });
});
