import { expect, test } from '@playwright/test';
import { expectCompactAction, expectSolidAction } from './actionSurface.js';
import copy from '../../src/locales/zh-CN/index.js';
import messageCopy from '../../src/locales/zh-CN/shared/messageFacts.js';
import { callsOf, mockApi, sessionPayload, STORED_PASSPHRASE, STORED_STUDENT_ID } from './fixtures.js';

const WEB_BASE = '/web';
const ROLE_LABEL = '综合事务 · 办公室';
// 测试会话里的当前组织名，用来证明底部不会显示它。
const ORG_NAME = '测试组织';

test('logout is solid coral and remains clear on press', async ({ page }) => {
  await mockApi(page);
  await page.goto('/web/portal');
  await expectCompactAction(page.locator('.notification-item .btn-quiet-danger').first(), true);
  await expectSolidAction(page.locator('.message-text-action').first());
  const logout = page.locator('.portal-session-footer .btn-danger');
  await expect(logout).toHaveCSS('background-color', 'rgb(239, 68, 68)');
  await expect(logout).toHaveCSS('color', 'rgb(255, 255, 255)');
  await expectSolidAction(logout);
  await logout.hover();
  await page.mouse.down();
  try {
    await expectSolidAction(logout);
  } finally {
    await page.mouse.move(1, 1);
    await page.mouse.up();
  }
});

test('portal search has one clear action and keeps native keyboard behavior', async ({ page }) => {
  await mockApi(page);
  await page.goto(`${WEB_BASE}/portal`);
  const input = page.locator('.app-search-input');
  const clear = page.locator('.app-search-clear');
  await input.fill('test');
  await expectSolidAction(clear);
  const bounds = await input.boundingBox();
  await input.click({ position: { x: bounds.width - 7, y: bounds.height / 2 } });
  await expect(input).toHaveValue('test');
  await clear.click();
  await expect(input).toHaveValue('');
  await expect(clear).toHaveCount(0);
  await input.fill('test');
  await input.press('Escape');
  await expect(input).toHaveValue('');
});

test('application services wait for access and appear together without staggered animations', async ({ page }) => {
  await mockApi(page);
  let release;
  let arrived;
  const requested = new Promise(resolve => { arrived = resolve; });
  const held = new Promise(resolve => { release = resolve; });
  await page.route('**/api/getCurrentAuthorizationAccess', async route => {
    arrived();
    await held;
    await route.fulfill({ json: { status: 'success', mode: 'enforced', revision: 1,
      organizationId: 'org-1', contextId: 'ctx-assignment', role: 'user',
      canInspectOwnAuthorization: true, capabilities: ['venue.purposes.share'], grantedCapabilities: ['venue.purposes.share'] } });
  });
  await page.goto(`${WEB_BASE}/portal`, { waitUntil: 'domcontentloaded' });
  await requested;
  const services = page.locator('section.card').filter({ has: page.locator('.app-search-bar') });
  await expect(services.getByRole('status')).toBeVisible();
  await expect(services.locator('.compact-segmented')).toHaveCount(0);
  await expect(services.locator('.app-grid-item')).toHaveCount(0);
  await services.evaluate(element => {
    window.portalCardCounts = [0];
    window.portalCardObserver = new MutationObserver(() => window.portalCardCounts.push(element.querySelectorAll('.app-grid-item').length));
    window.portalCardObserver.observe(element, { childList: true, subtree: true });
  });
  release();
  await expect(services.locator('.app-grid-item')).toHaveCount(11);
  expect(await page.evaluate(() => {
    window.portalCardObserver.disconnect();
    return [...new Set(window.portalCardCounts)];
  })).toEqual([0, 11]);
  await expect(services.getByRole('status')).toHaveCount(0);
  const checkAnimation = async selector => {
    const states = await services.locator(selector).evaluateAll(elements => elements.map(element => {
      const style = getComputedStyle(element);
      return { animation: style.animationName, delay: style.animationDelay, opacity: style.opacity };
    }));
    expect(states).toHaveLength(11);
    for (const state of states) expect(state).toEqual({ animation: 'none', delay: '0s', opacity: '1' });
  };
  await checkAnimation('.app-grid-item');
  await services.getByRole('button', { name: copy.portal.view.list, exact: true }).click();
  await checkAnimation('.nav-row');
  await page.getByPlaceholder(copy.portal.view.searchPlaceholder).fill(copy.portal.cards.messages);
  await expect(services.locator('.nav-row')).toHaveCount(1);
});

test('门户搜索与宫格、列表和空结果保持清晰间距', async ({ page }, testInfo) => {
  await mockApi(page);
  await page.goto(`${WEB_BASE}/portal`);
  const search = page.locator('.app-search-bar');
  const services = page.locator('section.card').filter({ has: search });
  const measurements = [];
  const checkResult = async (mode, selector) => {
    const result = services.locator(selector).first();
    await expect(result).toBeVisible();
    await services.evaluate(async element => {
      await Promise.all(element.getAnimations({ subtree: true }).map(animation => animation.finished.catch(() => {})));
    });
    const searchBox = await search.boundingBox();
    const resultBox = await result.boundingBox();
    const expectedGap = await services.evaluate(element => parseFloat(getComputedStyle(element).gap));
    const gap = resultBox.y - searchBox.y - searchBox.height;
    expect(gap).toBeGreaterThanOrEqual(9);
    expect(Math.abs(gap - expectedGap)).toBeLessThan(1);
    measurements.push({ mode, width: page.viewportSize().width, gap, expectedGap });
    await services.screenshot({ path: testInfo.outputPath(`portal-search-${mode}.png`) });
  };
  await checkResult('grid', '.app-grid-item');
  await services.getByRole('button', { name: copy.portal.view.list, exact: true }).click();
  await checkResult('list', '.nav-row');
  await page.getByPlaceholder(copy.portal.view.searchPlaceholder).fill('no-matching-application-20261126');
  await expect(services.getByText(copy.portal.view.noMatchingApps, { exact: true })).toBeVisible();
  await checkResult('empty', '.notification-empty');
  await expect(services.locator('.compact-segmented')).toHaveCount(0);
  await page.locator('.app-search-clear').click();
  await expect(services.locator('.compact-segmented-item-active')).toHaveText(copy.portal.view.list);
  await expect(services.locator('.nav-row').first()).toBeVisible();
  await testInfo.attach('portal-search-spacing', { body: JSON.stringify(measurements), contentType: 'application/json' });
  console.log(JSON.stringify({ project: testInfo.project.name, measurements }));
});

for (const location of ['portal', 'messages?tab=notifications']) {
  test(`另一端删除通知后当前${location}在刷新时移除`, async ({ page }) => {
    await mockApi(page);
    let removed = false;
    await page.route('**/api/listNotifications', async route => {
      await route.fulfill({json:{status:'success',items:removed?[]:[{
        id:'cross-device',type:'submission_progress',title:'跨设备删除测试',description:'通知',organizationId:'org',
        organizationName:'组织',isRead:false,createdAt:'2026-10-19T00:00:00Z'
      }],total:removed?0:1,unreadCount:removed?0:1,nextCursor:''}});
    });
    await page.clock.install();
    await page.goto(`${WEB_BASE}/${location}`);
    await expect(page.getByText(messageCopy.notificationTitles.submission_progress,{exact:true})).toBeVisible();
    await expect(page.getByText('跨设备删除测试',{exact:true})).toHaveCount(0);
    removed = true;
    await page.clock.fastForward(31000);
    await expect(page.getByText(messageCopy.notificationTitles.submission_progress,{exact:true})).toHaveCount(0);
    await page.reload();
    await expect(page.getByText(messageCopy.notificationTitles.submission_progress,{exact:true})).toHaveCount(0);
  });
}

async function login(page) {
  await page.goto(`${WEB_BASE}/login`);
  await page.getByLabel(copy.login.studentId).fill(STORED_STUDENT_ID);
  await page.getByLabel(copy.login.passphrase).fill(STORED_PASSPHRASE);
  await page.getByRole('button', { name: copy.login.loginAction }).click();
  await expect(page).toHaveURL(new RegExp(`${WEB_BASE}/portal$`));
}

test('未登录直接访问门户会进入登录页且不谎称登录过期', async ({ page }) => {
  await mockApi(page, { authenticated: false });
  await page.goto(`${WEB_BASE}/portal`);
  await expect(page).toHaveURL(new RegExp(`${WEB_BASE}/login`));
  await expect(page.getByRole('heading', { name: copy.login.passwordLogin })).toBeVisible();
  await expect(page.locator('.login-layout form > .section-title + .field .field-label')).toHaveText(copy.login.studentId);
  await expect(page.getByText(copy.login.relogin)).toHaveCount(0);
});

test('rejected password login stays on the form without an expired session warning', async ({ page }) => {
  await mockApi(page, { authenticated: false });
  await page.goto(WEB_BASE + '/login?reason=expired');
  await page.getByLabel(copy.login.studentId).fill(STORED_STUDENT_ID);
  await page.getByLabel(copy.login.passphrase).fill('invalid-fixture');
  await page.getByRole('button', { name: copy.login.loginAction }).click();
  await expect(page.getByText(copy.login.loginInvalid, { exact: true })).toBeVisible();
  await expect(page.getByText(copy.login.relogin)).toHaveCount(0);
  await page.getByLabel(copy.login.passphrase).fill(STORED_PASSPHRASE);
  await page.getByRole('button', { name: copy.login.loginAction }).click();
  await expect(page).toHaveURL(new RegExp(WEB_BASE + '/portal$'));
});

test('口令登录后进入门户并展示当前工作角色', async ({ page }) => {
  const api = await mockApi(page, { authenticated: false });
  await login(page);

  const loginCalls = callsOf(api.calls, 'auth/password/session');
  expect(loginCalls).toHaveLength(1);
  // 网页模式必须显式声明，服务端据此下发 HttpOnly Cookie 而不是明文令牌。
  expect(loginCalls[0].body.webSession).toBe(true);
  expect(loginCalls[0].headers['x-client-type']).toBe('web');
  expect(loginCalls[0].headers['x-client-version']).toBeTruthy();

  // 用问候语标题断言：电脑端侧栏与手机端顶栏展示位置不同，标题在两种布局下都可见。
  await expect(page.getByRole('heading', { name: new RegExp('测试用户') })).toBeVisible();
  // 共享 Hero 与里面的组织切换行都会展示工作角色，这里只断言第一处可见。
  await expect(page.getByText(ROLE_LABEL, { exact: true }).first()).toBeVisible();
  // 「应用服务」同时出现在侧栏、Hero 页签与板块标题，这里只断言板块标题。
  await expect(page.locator('.section-title', { hasText: copy.portal.view.servicesTitle }).first()).toBeVisible();
});

test('登录状态在使用中失效时回到登录页并说明原因', async ({ page }) => {
  const api = await mockApi(page);
  await login(page);
  // 等门户首屏数据加载完再让会话失效，避免把启动中的请求误判成失效触发点。
  await expect(page.getByText(messageCopy.notificationTitles.submission_progress, { exact: true })).toBeVisible();

  // 服务端会话失效后，下一次业务请求会返回登录失效。
  api.setSessionAlive(false);
  await page.getByRole('button', { name: copy.portal.cards.messages }).first().click();

  await expect(page).toHaveURL(new RegExp(`${WEB_BASE}/login`));
  await expect(page.getByText(copy.login.relogin)).toBeVisible();
});

test('门户通知进入对应详情后标记已读', async ({ page }) => {
  const api = await mockApi(page);
  await login(page);

  // 页面底部两行是固定品牌文案，取语言库常量；当前组织名不能顶替它。
  const footer = page.locator('.page-footer').first();
  await expect(footer.locator('.footer-name')).toHaveText(copy.common.appName);
  await expect(footer.locator('.footer-org')).toHaveText(copy.common.organizationName);
  await expect(footer.locator('.footer-org')).not.toHaveText(ORG_NAME);

  await expect(page.getByText('场地借用审批')).toBeVisible();
  await expect(page.getByText(messageCopy.notificationTitles.submission_progress, { exact: true })).toBeVisible();

  await page.getByText(messageCopy.notificationTitles.submission_progress, { exact: true }).click();
  await expect(page).toHaveURL(/\/audit\/submission\/submission-1$/);
  await expect.poll(() => callsOf(api.calls, 'markNotificationRead').length).toBe(1);

  const readCalls = callsOf(api.calls, 'markNotificationRead');
  expect(readCalls).toHaveLength(1);
  expect(readCalls[0].body.id).toBe('notification-1');
});

test('门户的全部标为已读与删除通知调用对应接口', async ({ page }) => {
  const api = await mockApi(page);
  await login(page);

  await page.getByRole('button', { name: copy.portal.view.markAllRead }).click();
  await expect.poll(() => callsOf(api.calls, 'markAllNotificationsRead').length).toBe(1);

  await page.getByRole('button', { name: copy.messages.view.deleteNotification }).click();
  await expect.poll(() => callsOf(api.calls, 'deleteNotification').length).toBe(1);
});

test('工作角色页可以切换岗位并回到门户', async ({ page }) => {
  const api = await mockApi(page);
  await login(page);

  await page.goto(`${WEB_BASE}/work-role`);
  await expect(page.getByText(copy.workRole.assignmentTitle, { exact: true })).toBeVisible();
  await expect(page.getByText(copy.workRole.adminTitle, { exact: true }).first()).toBeVisible();
  await expect(page.locator('.workspace-hero')).toHaveCount(1);
  await expect(page.locator('.workspace-hero')).not.toHaveClass(/workspace-hero-admin/);

  await page.getByRole('button', { name: new RegExp('管理权限') }).first().click();
  await expect(page).toHaveURL(new RegExp(`${WEB_BASE}/portal$`));

  const activateCalls = callsOf(api.calls, 'auth/contexts/activate');
  expect(activateCalls).toHaveLength(1);
  expect(activateCalls[0].body.contextId).toBe('ctx-admin');
  await expect(page.getByText('管理权限', { exact: true }).first()).toBeVisible();
  await page.locator('.workspace-context-card').click();
  await expect(page.locator('.workspace-hero')).toHaveClass(/workspace-hero-admin/);
  await page.locator('.workspace-context-card').click();
  await expect(page).toHaveURL(new RegExp(`${WEB_BASE}/work-role$`));
  await expect(page.locator('.workspace-hero')).toHaveClass(/workspace-hero-admin/);
});

test('消息中心按页签加载待办与通知，并可全部删除', async ({ page }) => {
  const api = await mockApi(page);
  await login(page);

  await page.goto(`${WEB_BASE}/messages`);
  await expect(page.getByText('场地借用审批')).toBeVisible();
  expect(callsOf(api.calls, 'listTodos').length).toBeGreaterThan(0);

  await page.getByRole('button', { name: copy.messages.view.notifications }).click();
  await expect(page.getByText(messageCopy.notificationTitles.submission_progress, { exact: true })).toBeVisible();
  expect(callsOf(api.calls, 'listNotifications').length).toBeGreaterThan(0);

  await page.getByRole('button', { name: copy.messages.view.clearAll }).click();
  await page.getByRole('dialog').getByRole('button', { name: copy.messages.view.clearAll }).click();
  await expect.poll(() => callsOf(api.calls, 'deleteAllNotifications').length).toBe(1);
});

test('退出登录会清除服务端凭证并回到登录页', async ({ page }) => {
  const api = await mockApi(page);
  await login(page);

  await page.getByRole('button', { name: copy.common.logout }).first().click();
  await page.getByRole('dialog').getByRole('button', { name: copy.common.logout }).click();

  await expect(page).toHaveURL(new RegExp(`${WEB_BASE}/login`));
  await expect.poll(() => callsOf(api.calls, 'auth/web/logout').length).toBe(1);
});

test('制作中的模块给出明确说明而不是空页面', async ({ page }) => {
  await mockApi(page);
  await login(page);

  await page.goto(`${WEB_BASE}/workbench?subApp=scoring`);
  await expect(page.getByText(copy.workbench.notPortedTitle)).toBeVisible();
  await expect(page.getByText(copy.workbench.notPortedBody)).toBeVisible();
});

test('未知地址给出入口而不是白屏', async ({ page }) => {
  await mockApi(page);
  await page.goto(`${WEB_BASE}/not-a-real-page`);
  await expect(page.getByText(copy.common.notFoundTitle)).toBeVisible();
});


test('organization search hides stale roles and long organization labels remain accessible', async ({ page }, info) => {
  if (info.project.name === 'phone') await page.setViewportSize({width:320,height:568});
  const api = await mockApi(page);
  const data = sessionPayload();
  const longName = 'AnotherOrganizationWithALongUnbrokenNameForSelection'.repeat(2);
  const other = { id:'org-2', name:longName, roles:['user'], contextIds:['ctx-2'] };
  data.organizations.push(other, ...[3,4,5].map(i=>({id:'org-'+i,name:'Org '+i,roles:['user'],contextIds:[]})));
  data.workContexts.push({...data.workContexts[0],contextId:'ctx-2',organizationId:other.id,organizationName:longName,label:'Another role',isCurrent:false});
  await page.route('**/api/auth/contexts', route => route.fulfill({json:data}));
  await page.goto('/web/work-role');
  const search = page.getByRole('searchbox');
  await search.fill('no matching name');
  await expect(page.getByRole('status')).toContainText(copy.workRole.noMatchingOrg);
  await expect(page.locator('.role-row')).toHaveCount(0);
  await search.fill('Another');
  await expect(page.locator('.role-row')).toHaveCount(0);
  const org = page.getByRole('button',{name:longName,exact:true});
  await expect(org).toHaveCSS('font-weight', '700');
  await org.click();
  await expect(org).toHaveAttribute('aria-pressed','true');
  await expect(org).toHaveCSS('font-weight', '700');
  await expect(page.locator('.role-row')).toHaveCount(1);
  await expect(page.locator('.role-row')).toContainText('Another role');
  await expect(page.locator('.role-row .list-row-title')).toHaveCSS('font-weight', '700');
  await expect(page.locator('.role-row .soft').first()).toHaveCSS('font-weight', '400');
  await search.clear();
  await expect(org).toHaveAttribute('aria-pressed','true');
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
  expect(callsOf(api.calls,'auth/contexts/activate')).toHaveLength(0);
  await page.goto('/web/messages?tab=notifications');
  const scope = page.getByRole('combobox',{name:copy.messages.organizationScope});
  await scope.focus();
  await scope.press('ArrowDown');
  await scope.press('ArrowDown');
  await expect(scope).toHaveValue(other.id);
  await expect(page.locator('.wrapping-select-value')).toHaveText(longName);
  expect(await scope.evaluate(element => {
    const r = element.getBoundingClientRect(), parent = element.parentElement.getBoundingClientRect();
    return r.width >= parent.width-3 && r.height >= parent.height-3 && parent.right <= innerWidth;
  })).toBe(true);
  await expect.poll(()=>callsOf(api.calls,'listNotifications').at(-1)?.body.organizationId).toBe(other.id);
});
