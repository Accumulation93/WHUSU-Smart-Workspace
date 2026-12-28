import { expect, test } from '@playwright/test';
import { mockApi, CURRENT_CONTEXT } from './fixtures.js';
import copy from '../../src/locales/zh-CN/shared/identityCard.js';
import { createRequire } from 'node:module';
const verificationImage = await createRequire(import.meta.url)('../../../server/node_modules/qrcode').toDataURL('https://accumulation93.com/web/identity-card/verify?token=' + 'a'.repeat(32), {width:1024,margin:4,errorCorrectionLevel:'H',color:{dark:'#000000ff',light:'#ffffff00'}});
const card = {name:'Identity Example',organization:'Example organization',position:'Member · Department',state:copy.active,
  stateCode:'active',positionFacts:{assignmentLabel:'Member · Department',role:'user',hasAssignment:true}};
const image = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jU1sAAAAASUVORK5CYII=';
test('identity-card policy update alone can save without requesting a new code', async ({ page }, info) => {
  await mockApi(page);
  const capabilities = ['identity.cardPolicy.update'];
  await page.route('**/api/getCurrentAuthorizationAccess', route => route.fulfill({ json: { status: 'success', mode: 'enforced',
    organizationId: CURRENT_CONTEXT.organizationId, contextId: CURRENT_CONTEXT.contextId, role: CURRENT_CONTEXT.role,
    capabilities, grantedCapabilities: capabilities } }));
  let policy = { version: 0, issueEnabled: true, publicVerificationEnabled: true };
  let issued = 0;
  await page.route('**/api/createMyIdentityCardCode', route => { issued++; return route.fulfill({ json: {status:'success'} }); });
  await page.route('**/api/getIdentityCardPolicy', route => route.fulfill({ json: { status: 'success', canUpdate: true, policy } }));
  await page.route('**/api/saveIdentityCardPolicy', route => {
    expect(route.request().postDataJSON()).toEqual({ expectedVersion: 0, issueEnabled: true, publicVerificationEnabled: false });
    policy = { ...policy, version: 1, publicVerificationEnabled: false };
    return route.fulfill({ json: { status: 'success', canUpdate: true, policy } });
  });
  await page.goto('/web/identity-card?area=management');
  const verificationToggle = page.getByRole('switch', { name: copy.management.publicVerification });
  await expect(verificationToggle).toBeChecked();
  await verificationToggle.uncheck();
  const managementPanel = page.getByRole('region', { name: copy.management.title });
  await managementPanel.getByRole('button').click();
  await expect(page.getByRole('status')).toHaveText(copy.management.saved);
  await page.reload();
  await expect(verificationToggle).toBeEnabled();
  await expect(verificationToggle).not.toBeChecked();
  expect(issued).toBe(0);
  await page.screenshot({ path: info.outputPath('identity-card-management.png'), fullPage: true, animations: 'disabled' });
});
test('hero opens identity card while work-role button keeps its action', async ({page}, info) => {
  await mockApi(page);
  await page.route('**/api/getMyIdentityCard',r=>r.fulfill({json:{status:'success',valid:true,card}}));
  await page.route('**/api/createMyIdentityCardCode',r=>r.fulfill({json:{status:'success',valid:true,card,image,verificationImage}}));
  await page.goto('/web/portal');
  await page.locator('.workspace-context-card').click();
  await expect(page).toHaveURL(/work-role/);
  await page.goto('/web/portal');
  await page.locator('.workspace-app-name').click();
  await expect(page).toHaveURL(/identity-card$/);
  await expect(page.getByRole('img',{name:copy.scanHint})).toBeVisible();
  await expect(page.locator('.workspace-hero .workspace-person-name')).toHaveText(card.name);
  await expect(page.locator('.identity-header')).toHaveCount(0);
  await expect(page.locator('.identity-image')).toHaveAttribute('src',verificationImage);
  const scanBackground = await page.locator('.identity-image').evaluate(el=>getComputedStyle(el).backgroundImage);
  expect(scanBackground).toBe('none');
  expect(await page.locator('.identity-image').evaluate(el=>getComputedStyle(el).backgroundColor)).toBe('rgba(0, 0, 0, 0)');
  const pixels = createRequire(import.meta.url)('../../../server/node_modules/pngjs').PNG.sync.read(await page.locator('.identity-image').screenshot({animations:'disabled'}));
  const decoded = createRequire(import.meta.url)('../../../server/node_modules/jsqr')(new Uint8ClampedArray(pixels.data),pixels.width,pixels.height);
  expect(decoded?.data).toBe('https://accumulation93.com/web/identity-card/verify?token='+'a'.repeat(32));
  await page.getByRole('button',{name:copy.miniProgramCode,exact:true}).click();
  await expect(page.locator('.identity-image')).toHaveAttribute('src',image);
  expect(await page.locator('.identity-image').evaluate(el=>getComputedStyle(el).backgroundImage)).toBe(scanBackground);
  await page.getByRole('button',{name:copy.verificationCode,exact:true}).click();
  await expect(page.getByRole('button',{name:copy.originalImage,exact:true})).toBeVisible();
  const original = await page.getByRole('button', { name: copy.originalImage, exact: true }).boundingBox();
  const refresh = await page.getByRole('button', { name: copy.refresh, exact: true }).boundingBox();
  expect(original?.y).toBe(refresh?.y);
  expect(original?.height).toBe(refresh?.height);
  await expect(page.getByRole('button', { name: copy.originalImage, exact: true })).toHaveCSS('color', 'rgb(248, 250, 255)');
  await expect(page.getByRole('button', { name: copy.originalImage, exact: true })).toHaveCSS('background-color', 'rgb(48, 107, 236)');
  await expect(page.getByRole('button', { name: copy.refresh, exact: true })).toHaveCSS('color', 'rgb(30, 41, 59)');
  await page.evaluate(()=>window.scrollTo(0,0));
  await page.screenshot({path:info.outputPath('identity-card.png'),fullPage:true,animations:'disabled'});
  const geometry = await page.evaluate(() => ({hero:document.querySelector('.workspace-hero').getBoundingClientRect().bottom, body:document.querySelector('.identity-card').getBoundingClientRect().top, overflow:document.documentElement.scrollWidth > innerWidth}));
  expect(geometry.body - geometry.hero).toBeGreaterThanOrEqual(8);
  expect(geometry.overflow).toBe(false);
  const clock = page.getByRole('timer', { name: copy.currentTime });
  await expect(page.getByText(copy.currentTime, { exact: true })).toHaveCount(0);
  await expect(clock).toHaveCSS('text-align', 'center');
  const metrics = await clock.evaluate(el => {
    const value = el.querySelector('.identity-time-value');
    const rect = el.getBoundingClientRect(), time = value.getBoundingClientRect();
    return { center: Math.abs(rect.x + rect.width / 2 - time.x - time.width / 2), font: parseFloat(getComputedStyle(value).fontSize) };
  });
  expect(metrics.center).toBeLessThan(1);
  expect(metrics.font).toBeGreaterThanOrEqual(24);
  await page.locator('.workspace-context-card').click();
  await expect(page).toHaveURL(/work-role/);
});
test('anonymous verification reads only code and renders invalid state after refresh', async ({page}, info) => {
  await mockApi(page,{authenticated:false});
  await page.route('**/api/auth/contexts',r=>r.fulfill({status:401,json:{status:'unauthorized'}}));
  let valid = true, reads = 0;
  await page.route('**/api/verifyIdentityCard',r=>{
    reads++; expect(r.request().postDataJSON()).toEqual({token:'a'.repeat(32)});
    return r.fulfill({json:{status:'success',valid,...(valid?{card,checkedAt:'2026-10-23T08:00:00.000Z'}:{})}});
  });
  await page.goto('/web/identity-card/verify?token='+'a'.repeat(32));
  await expect(page.locator('.identity-name')).toHaveText(card.name);
  await expect(page.getByText(copy.verified,{exact:true})).toBeVisible();
  await expect(page.locator('.identity-time:not(.identity-live-time) .identity-time-value')).toHaveText('2026-10-23 16:00');
  await expect(page.locator('.identity-image')).toHaveCount(0);
  await expect(page.locator('.workspace-context-card')).toHaveCount(0);
  await expect(page.locator('.workspace-hero')).toBeVisible();
  await expect(page.locator('.workspace-hero .workspace-person-name')).toHaveCount(0);
  await expect(page.getByRole('button',{name:copy.retry,exact:true})).toHaveCount(0);
  await page.screenshot({path:info.outputPath('identity-verification.png'),fullPage:true,animations:'disabled'});
  valid=false;
  await page.getByRole('button',{name:copy.refreshVerification,exact:true}).click();
  await expect(page.getByText(copy.verificationUnavailable,{exact:true})).toBeVisible();
  await expect(page.getByRole('button',{name:copy.retry,exact:true})).toBeVisible();
  await expect(page.locator('.identity-name')).toHaveCount(0);
  expect(reads).toBe(2);
});

for (const activeContextId of ['ctx-assignment', 'ctx-admin']) {
  test(`verification keeps viewer hero separate from subject for ${activeContextId}`, async ({ page }) => {
    await mockApi(page, { activeContextId });
    await page.route('**/api/verifyIdentityCard', r => r.fulfill({ json: { status: 'success', valid: true, card, checkedAt: '2026-10-23T08:00:00.000Z' } }));
    await page.goto('/web/identity-card/verify?token=' + 'a'.repeat(32));
    await expect(page.locator('.workspace-person-name')).toHaveText(CURRENT_CONTEXT.name);
    await expect(page.locator('.identity-name')).toHaveText(card.name);
    await expect(page.locator('.workspace-hero')).not.toContainText(card.name);
    await expect(page.locator('.workspace-hero-admin')).toHaveCount(activeContextId === 'ctx-admin' ? 1 : 0);
    const gap = await page.evaluate(() => document.querySelector('.identity-card').getBoundingClientRect().top - document.querySelector('.workspace-hero').getBoundingClientRect().bottom);
    expect(gap).toBeGreaterThanOrEqual(8);
    await page.locator('.workspace-context-card').click();
    await expect(page).toHaveURL(/work-role/);
  });
}
test('admin identity retains dark hero and clock advances without network polling', async ({page}) => {
  await page.clock.install({ time: new Date('2026-11-10T08:00:00Z') });
  await mockApi(page,{activeContextId:'ctx-admin'});
  let reads=0;
  await page.route('**/api/getMyIdentityCard',r=>{reads++;return r.fulfill({json:{status:'success',valid:true,card}});});
  await page.route('**/api/createMyIdentityCardCode',r=>r.fulfill({json:{status:'success',valid:true,card,image,verificationImage}}));
  await page.goto('/web/identity-card');
  await expect(page.locator('.workspace-hero-admin')).toBeVisible();
  await expect(page.locator('.identity-clock-date')).toHaveText('2026-11-10');
  await expect(page.locator('.identity-time-value')).toHaveText('16:00:00');
  await page.clock.fastForward(1000);
  await expect(page.locator('.identity-time-value')).toHaveText('16:00:01');
  await page.clock.fastForward(59000);
  await expect(page.locator('.identity-time-value')).toHaveText('16:01:00');
  expect(reads).toBe(1);
});

test('personal card shows no-position once after refresh and retains context switching', async ({page}, info) => {
  await mockApi(page);
  let current = card;
  await page.route('**/api/getMyIdentityCard', route => route.fulfill({json:{
    status:'success', valid:true, codeDisabledByPolicy:true, card:current
  }}));
  await page.goto('/web/identity-card');
  await expect(page.locator('.identity-own-status')).toHaveText(copy.active);
  await expect(page.locator('.identity-fields')).toContainText(card.position);
  current = {...card, stateCode:'no_position', positionFacts:{ role:'user', hasAssignment:false }};
  await page.locator('.identity-card').getByRole('button', { name:copy.refresh, exact:true }).click();
  await expect(page.locator('.identity-fields').getByText(copy.noPosition, {exact:true})).toHaveCount(1);
  await expect(page.getByText(copy.noPosition,{exact:true})).toHaveCount(1);
  await expect(page.getByText(card.position,{exact:true})).toHaveCount(0);
  await expect(page.locator('.workspace-person-name')).toHaveText(card.name);
  const change = page.locator('.workspace-context-card');
  await expect(change).toContainText(card.organization);
  await page.screenshot({path:info.outputPath('own-no-position.png'),fullPage:true,animations:'disabled'});
  await change.click();
  await expect(page).toHaveURL(/\/work-role$/);
});
test('verification uses plain detail fields and shows no-position only once', async ({page}) => {
  await mockApi(page,{authenticated:false});
  const longCard = {...card,name:'Example member with a long display name',organization:'Example university organization '.repeat(10),stateCode:'no_position',positionFacts:{role:'user',hasAssignment:false}};
  await page.route('**/api/verifyIdentityCard',r=>r.fulfill({json:{status:'success',valid:true,card:longCard,checkedAt:'2026-11-10T08:00:00.000Z'}}));
  await page.goto('/web/identity-card/verify?token='+'a'.repeat(32));
  await expect(page.getByText(copy.noPosition,{exact:true})).toHaveCount(1);
  const presentation = await page.evaluate(() => ({
    header:getComputedStyle(document.querySelector('.identity-header')).backgroundImage,
    gap:document.querySelector('.identity-body').getBoundingClientRect().top-document.querySelector('.identity-header').getBoundingClientRect().bottom,
    chips:document.querySelectorAll('.identity-verification .chip').length,
    fields:[...document.querySelectorAll('.identity-field')].map(el=>({border:getComputedStyle(el).borderTopWidth,background:getComputedStyle(el).backgroundImage})),
    overflow:document.documentElement.scrollWidth>innerWidth
  }));
  expect(presentation.header).toContain('linear-gradient');
  expect(presentation.gap).toBeGreaterThanOrEqual(8);
  expect(presentation.chips).toBe(0);
  expect(presentation.overflow).toBe(false);
  for (const field of presentation.fields) { expect(field.border).toBe('1px'); expect(field.background).toContain('linear-gradient'); }
});
test('code service failure retains basic identity and offers retry', async ({page}) => {
  await mockApi(page);
  await page.route('**/api/getMyIdentityCard',r=>r.fulfill({json:{status:'success',valid:true,card}}));
  await page.route('**/api/createMyIdentityCardCode',r=>r.fulfill({status:503,json:{status:'identity_card_unavailable'}}));
  await page.goto('/web/identity-card');
  await expect(page.getByText(copy.failure,{exact:true})).toBeVisible();
  await expect(page.locator('.workspace-person-name')).toHaveText(card.name);
  await expect(page.getByRole('button',{name:copy.refresh,exact:true})).toBeEnabled();
});

test('a disabled code policy keeps basic identity without starting code generation', async ({ page }) => {
  await mockApi(page);
  let issued = 0;
  await page.route('**/api/getMyIdentityCard', route => route.fulfill({ json: { status: 'success', valid: true, card, codeDisabledByPolicy: true } }));
  await page.route('**/api/createMyIdentityCardCode', route => { issued++; return route.fulfill({ json: { status: 'success' } }); });
  await page.goto('/web/identity-card');
  await expect(page.getByText(copy.codeDisabledByPolicy, { exact: true })).toBeVisible();
  await expect(page.locator('.workspace-person-name')).toHaveText(card.name);
  await expect(page.locator('.identity-image')).toHaveCount(0);
  expect(issued).toBe(0);
});

test('public identity exposes structured position cards and a local clock without revalidation', async ({page}, info) => {
  await page.clock.install({ time: new Date('2026-11-10T08:00:00Z') });
  await mockApi(page,{authenticated:false});
  let reads=0;
  await page.route('**/api/verifyIdentityCard',r=>{ reads++; return r.fulfill({json:{status:'success',valid:true,checkedAt:'2026-11-10T08:00:00.000Z',card:{...card,positionFacts:{...card.positionFacts,department:'Department A',identityCategory:'Coordinator',workGroup:'Group A'}}}}); });
  await page.goto('/web/identity-card/verify?token='+'a'.repeat(32));
  await expect(page.locator('.identity-field')).toHaveCount(4);
  for (const value of ['Department A','Coordinator','Group A']) await expect(page.locator('.identity-field').getByText(value,{exact:true})).toBeVisible();
  for (const field of await page.locator('.identity-field').all()) {
    const metrics = await field.evaluate(element => {
      const label = element.querySelector('.muted'), value = element.querySelector('strong');
      return { label: parseFloat(getComputedStyle(label).fontSize), value: parseFloat(getComputedStyle(value).fontSize), overflow: element.scrollWidth > element.clientWidth };
    });
    expect(metrics.value).toBeGreaterThan(metrics.label);
    expect(metrics.overflow).toBe(false);
  }
  await page.screenshot({path:info.outputPath('identity-structured-fields.png'),fullPage:true,animations:'disabled'});
  const clock=page.locator('.identity-live-time .identity-time-value');
  await expect(page.locator('.identity-clock-date')).toHaveText('2026-11-10');
  await expect(clock).toHaveText('16:00:00');
  await page.clock.fastForward(1000);
  await expect(clock).toHaveText('16:00:01');
  await page.clock.fastForward(59000);
  await expect(clock).toHaveText('16:01:00');
  await expect(page.locator('.identity-time:not(.identity-live-time) .identity-time-value')).toHaveText('2026-11-10 16:00');
  expect(reads).toBe(1);
});

test('public identity fills a final unpaired field while keeping paired fields side by side', async ({page}, info) => {
  await mockApi(page,{authenticated:false});
  let facts = {role:'user',hasAssignment:false};
  await page.route('**/api/verifyIdentityCard', r => r.fulfill({json:{status:'success',valid:true,card:{
    ...card, stateCode:facts.hasAssignment ? 'active' : 'no_position', positionFacts:facts
  }}}));
  const verify = async (index, count) => {
    await page.goto('/web/identity-card/verify?token=' + String(index).repeat(32));
    const fields = page.locator('.identity-field');
    await expect(fields).toHaveCount(count);
    await page.locator('.identity-fields').screenshot({path:info.outputPath('public-' + count + '.png'), animations:'disabled'});
    return fields.evaluateAll(list => list.map(el => el.getBoundingClientRect().width));
  };
  const [org, position] = await verify(1, 2);
  expect(position).toBeCloseTo(org, 0);
  facts = {role:'user',hasAssignment:true,department:'A',identityCategory:'B'};
  const [organization, department, identity] = await verify(2, 3);
  expect(department).toBeLessThan(organization / 2);
  expect(identity).toBeCloseTo(department, 0);
  facts.workGroup = 'C';
  const [first,,,last] = await verify(3, 4);
  expect(last).toBeCloseTo(first, 0);
});

async function personalPolicy(page, options = {}) {
  await mockApi(page);
  const capabilities = ['identity.cardPolicy.update'];
  const state = {
    policy: { version: 4, issueEnabled: true, publicVerificationEnabled: true, ...options },
    reads: 0, policyReads: 0, issues: 0, writes: [], failed: false,
    panel: page.getByRole('region', { name: copy.management.title }),
    refresh: page.getByRole('button', { name: copy.refresh, exact: true }),
    verification: page.getByRole('switch', { name: copy.management.publicVerification }),
    issue: page.getByRole('switch', { name: copy.management.issue }),
    picture: page.locator('.identity-image')
  };
  state.save = state.panel.getByRole('button');
  const reply = (route, result) => route.fulfill({ json: { status: 'success', ...result } });
  await page.route('**/api/getCurrentAuthorizationAccess', route => reply(route, {
    mode: 'enforced', organizationId: CURRENT_CONTEXT.organizationId, contextId: CURRENT_CONTEXT.contextId,
    role: CURRENT_CONTEXT.role, capabilities, grantedCapabilities: capabilities
  }));
  await page.route('**/api/getMyIdentityCard', route => {
    state.reads++;
    if (state.failed) return route.fulfill({ status: 503, json: { status: 'identity_card_unavailable' } });
    return reply(route, { valid: true, card, codeDisabledByPolicy: !state.policy.issueEnabled || !state.policy.publicVerificationEnabled });
  });
  await page.route('**/api/createMyIdentityCardCode', async route => {
    state.issues++;
    if (state.waitForCode) await state.waitForCode;
    return reply(route, { valid: true, card, image, verificationImage });
  });
  await page.route('**/api/getIdentityCardPolicy', route => {
    state.policyReads++;
    return reply(route, { canUpdate: true, policy: state.policy });
  });
  await page.route('**/api/saveIdentityCardPolicy', async route => {
    const payload = route.request().postDataJSON();
    state.writes.push(payload);
    if (state.waitForSave) await state.waitForSave;
    if (payload.expectedVersion !== state.policy.version) return route.fulfill({ status: 409, json: { status: 'authorization_conflict' } });
    state.policy = { issueEnabled: payload.issueEnabled, publicVerificationEnabled: payload.publicVerificationEnabled,
      version: state.policy.version + 1 };
    return reply(route, { canUpdate: true, policy: state.policy });
  });
  return state;
}

async function setHidden(page, hidden) {
  await page.evaluate(value => {
    if (value) Object.defineProperty(document, 'hidden', { configurable: true, value: true });
    else delete document.hidden;
    document.dispatchEvent(new Event('visibilitychange'));
  }, hidden);
}

test('refresh keeps the policy draft and saved public verification controls both codes', async ({ page }, info) => {
  const state = await personalPolicy(page);
  await page.goto('/web/identity-card');
  await expect(state.picture).toBeVisible();
  await state.verification.uncheck();
  await state.refresh.click();
  await expect.poll(() => state.issues).toBe(2);
  await expect(state.picture).toBeVisible();
  await expect(state.verification).not.toBeChecked();
  await expect(state.save).toBeEnabled();
  expect(state.policyReads).toBe(1);
  expect(state.writes).toHaveLength(0);
  await page.getByRole('button', { name: copy.miniProgramCode, exact: true }).click();
  await state.save.click();
  await expect(state.panel.getByRole('status')).toHaveText(copy.management.saved);
  await expect(state.picture).toHaveCount(0);
  await expect(page.getByRole('button', { name: copy.originalImage })).toHaveCount(0);
  await expect(page.getByRole('alert')).toHaveText(copy.codeDisabledByPolicy);
  await expect(page.locator('.identity-fields')).toContainText(card.organization);
  await page.screenshot({ path: info.outputPath('personal-public-disabled.png'), fullPage: true, animations: 'disabled' });
  await state.verification.check();
  await state.save.click();
  await expect(state.picture).toHaveAttribute('src', verificationImage);
  await expect(state.save).toBeDisabled();
  expect(state.writes).toEqual([
    { expectedVersion: 4, issueEnabled: true, publicVerificationEnabled: false },
    { expectedVersion: 5, issueEnabled: true, publicVerificationEnabled: true }
  ]);
  expect(state.issues).toBe(3);
  await page.reload();
  await expect(state.verification).toBeChecked();
  await expect(state.picture).toBeVisible();
});

test('stopping issuance preserves an existing public code until refresh', async ({ page }) => {
  const state = await personalPolicy(page);
  await page.goto('/web/identity-card');
  await expect(state.picture).toBeVisible();
  await state.issue.uncheck();
  await state.save.click();
  await expect(state.panel.getByRole('status')).toHaveText(copy.management.saved);
  await expect(state.picture).toHaveAttribute('src', verificationImage);
  await expect(page.getByRole('alert')).toHaveCount(0);
  expect(state.issues).toBe(1);
  await state.refresh.click();
  await expect(page.getByRole('alert')).toHaveText(copy.codeDisabledByPolicy);
  await expect(state.picture).toHaveCount(0);
  expect(state.issues).toBe(1);
});

test('late image cannot restore a disabled code and a failed reread does not undo the confirmed policy', async ({ page }) => {
  const state = await personalPolicy(page);
  let release;
  state.waitForCode = new Promise(resolve => { release = resolve; });
  await page.goto('/web/identity-card');
  await expect.poll(() => state.issues).toBe(1);
  const response = page.waitForResponse('**/api/createMyIdentityCardCode');
  try {
    await state.verification.uncheck();
    await state.save.click();
    await expect(page.getByRole('alert')).toHaveText(copy.codeDisabledByPolicy);
  } finally { release(); }
  await (await response).finished();
  await expect(state.refresh).toBeEnabled();
  await expect(state.picture).toHaveCount(0);
  state.failed = true;
  await state.verification.check();
  await state.save.click();
  await expect.poll(() => state.reads).toBe(2);
  await expect(page.getByRole('alert')).not.toHaveText(copy.codeDisabledByPolicy);
  await expect(state.panel.getByRole('status')).toHaveText(copy.management.saved);
  await expect(state.save).toBeDisabled();
  state.failed = false;
  await state.refresh.click();
  await expect(state.picture).toBeVisible();
  expect(state.writes).toHaveLength(2);
});

test('visibility changes keep the same draft and never duplicate pending policy saves', async ({ page }) => {
  const state = await personalPolicy(page);
  await page.goto('/web/identity-card');
  await expect(state.picture).toBeVisible();
  await state.verification.uncheck();
  await setHidden(page, true);
  await expect(state.picture).toHaveCount(0);
  await setHidden(page, false);
  await expect.poll(() => state.policyReads).toBe(2);
  await expect(state.save).toBeEnabled();
  await expect(state.verification).not.toBeChecked();
  let release;
  state.waitForSave = new Promise(resolve => { release = resolve; });
  try {
    await state.save.click();
    await expect.poll(() => state.writes.length).toBe(1);
    await setHidden(page, true);
    await setHidden(page, false);
    await expect(state.save).toBeDisabled();
    await expect(state.picture).toHaveCount(0);
  } finally { release(); }
  await expect(state.panel.getByRole('status')).toHaveText(copy.management.saved);
  await expect(page.getByRole('alert')).toHaveText(copy.codeDisabledByPolicy);
  expect(state.writes).toHaveLength(1);
});
