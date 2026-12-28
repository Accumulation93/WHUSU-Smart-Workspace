const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const source = fs.readFileSync(path.resolve(__dirname, '..', 'identitySwitch.js'), 'utf8');

test('工作上下文只挂在自身组织下', () => {
  assert.doesNotMatch(source, /item\.scope === 'global' \|\|/);
  assert.match(source, /normalizeText\(item\.organizationId\) === normalizeText\(draftOrganizationId\)/);
});

test('激活工作上下文前校验其组织与当前草稿组织一致', () => {
  const handlerStart = source.indexOf('async onContextTap(e)');
  const activateStart = source.indexOf('authContext.activateContext(contextId)', handlerStart);
  const handler = source.slice(handlerStart, activateStart);
  assert.ok(handlerStart >= 0 && activateStart > handlerStart);
  assert.match(handler, /targetContext/);
  assert.match(handler, /targetContext\.organizationId/);
  assert.match(handler, /this\.data\.draftOrganizationId/);
  assert.match(handler, /return;/);
});

function switchPage(refreshCatalog, options = {}) {
  let page;
  let requestVersion = 0;
  const activated = [];
  const issues = [];
  const modals = [];
  const routes = [];
  vm.runInNewContext(source, {
    wx: {
      navigateBack(callbacks) {
        routes.push('back');
        if (options.root && callbacks) callbacks.fail();
      }
    },
    Page: definition => { page = definition; },
    require(name) {
      if (name.endsWith('/authContext')) return {
        refreshCatalog,
        async activateContext(id) {
          activated.push(id);
          if (options.activate) await options.activate(id);
        }
      };
      if (name.endsWith('/appToast')) return { showModal(config) { modals.push(config); } };
      if (name.endsWith('/orgSession')) return {
        consume() { return { changed: !!options.changed }; },
        getSnapshot() { return { role: 'user' }; },
        invalidateRequests() { requestVersion++; },
        beginRequest() { return ++requestVersion; },
        isRequestCurrent(_, request) { return requestVersion === request; }
      };
      if (name.endsWith('/actionFeedback')) return reason => issues.push(reason);
      if (name.endsWith('/contextRouteGuard')) return { finishSwitch() { routes.push('portal'); } };
      return require(path.resolve(__dirname, '..', name));
    }
  });
  page.setData = patch => Object.assign(page.data, patch);
  const catalog = {
    organizations: Array.from({length: 8}, (_, i) => ({ id:'org' + i, name:'Group ' + i })),
    workContexts: [
      { contextId:'current', role:'user', organizationId:'org0' },
      { contextId:'other', role:'admin', organizationId:'org0' },
      { contextId:'new', role:'user', organizationId:'org1' }
    ],
    selection: { organizationId:'org0', contextId:'current' }
  };
  page.applyCatalog(catalog);
  page._active = true;
  return { page, catalog, activated, issues, modals, routes };
}

const tap = id => ({ currentTarget: { dataset: { id } } });

test('组织搜索不会显示或激活已被过滤的岗位，清除搜索保留主动选择', async () => {
  const { page, activated } = switchPage();
  page.onOrganizationSearch({detail:{value:'missing'}});
  assert.equal(page.data.assignmentContexts.length, 0);
  assert.equal(page.data.adminContexts.length, 0);
  assert.equal(page.data.draftOrganizationName, '');
  await page.onContextTap(tap('other'));
  assert.deepEqual(activated, []);
  page.onOrganizationSearch({detail:{value:'group 1'}});
  page.onOrganizationTap(tap('org0'));
  assert.equal(page.data.assignmentContexts.length, 0);
  page.onOrganizationTap(tap('org1'));
  page.clearOrganizationSearch();
  assert.equal(page.data.draftOrganizationId, 'org1');
  assert.equal(page.data.assignmentContexts[0].contextId, 'new');
  await page.onContextTap(tap('new'));
  assert.deepEqual(activated, ['new']);
});

test('组织刷新不复活被过滤的岗位，搜索框消失时重置不可见筛选', () => {
  const { page, catalog } = switchPage();
  page.onOrganizationSearch({detail:{value:'group 1'}});
  page.applyCatalog(catalog);
  assert.equal(page.data.assignmentContexts.length, 0);
  page.applyCatalog({...catalog, organizations:catalog.organizations.slice(0,2)});
  assert.equal(page.data.showOrganizationSearch, false);
  assert.equal(page.data.organizationKeyword, '');
  assert.equal(page.data.filteredOrganizations.length, 2);
  assert.equal(page.data.assignmentContexts[0].contextId, 'current');
  assert.equal(page.data.adminContexts[0].contextId, 'other');
});

test('逐字输入包含空格的组织名称时保留输入内容，匹配仍忽略首尾空格和大小写', () => {
  const { page, catalog } = switchPage();
  const name = 'Group ' + 'Organization'.repeat(6);
  catalog.organizations[1].name = name;
  page.applyCatalog(catalog);
  for (const character of name.toLowerCase() + ' ') {
    page.onOrganizationSearch({ detail: { value: page.data.organizationKeyword + character } });
  }
  assert.equal(page.data.organizationKeyword, name.toLowerCase() + ' ');
  assert.equal(page.data.filteredOrganizations.length, 1);
  page.onOrganizationTap(tap('org1'));
  assert.equal(page.data.draftOrganizationName, name);
});

test('目录读取失败后可以重试，成功的空目录不再提示读取失败', async () => {
  const template = fs.readFileSync(path.resolve(__dirname, '..', 'identitySwitch.wxml'), 'utf8');
  assert.ok(template.includes('bindtap="loadCatalog"'));
  assert.ok(template.includes('wx:elif="{{!catalogFailed && !organizations.length}}"'));
  let attempts = 0;
  const empty = { organizations: [], workContexts: [], selection: {} };
  const { page, issues } = switchPage(async () => {
    if (++attempts === 1) throw new Error('offline');
    return empty;
  });
  page.applyCatalog(empty);
  await page.loadCatalog();
  assert.equal(page.data.loading, false);
  assert.equal(page.data.catalogFailed, true);
  assert.deepEqual(issues, ['read']);
  await page.loadCatalog();
  assert.equal(page.data.catalogFailed, false);
  assert.equal(page.data.organizations.length, 0);
  assert.equal(attempts, 2);
  assert.deepEqual(issues, ['read']);
});

test('页面隐藏后到达的目录错误不会在其他页面弹出', async () => {
  let rejectRequest;
  const { page, issues } = switchPage(() => new Promise((_, reject) => { rejectRequest = reject; }));
  const request = page.loadCatalog();
  page.onHide();
  rejectRequest(new Error('late'));
  await request;
  assert.equal(page.data.catalogFailed, false);
  assert.deepEqual(issues, []);
});

test('一人两岗按岗位编号切换，重复点击只提交一次并重新进入门户', async () => {
  let done;
  const { page, catalog, activated, routes } = switchPage(null, {
    activate: () => new Promise(resolve => { done = resolve; })
  });
  const first = catalog.workContexts[0];
  first.name = 'Department'.repeat(8);
  first.assignmentId = 'first';
  catalog.workContexts.push({ ...first, contextId: 'second', assignmentId: 'second' });
  page.applyCatalog(catalog);
  assert.deepEqual(Array.from(page.data.assignmentContexts, row => [row.assignmentId, row.current]),
    [['first', true], ['second', false]]);
  const request = page.onContextTap(tap('second'));
  await page.onContextTap(tap('other'));
  assert.equal(page.data.switchingContextId, 'second');
  done();
  await request;
  assert.deepEqual(activated, ['second']);
  assert.deepEqual(routes, ['portal']);
});

test('点当前岗位只返回，独立入口无上一页时回门户，两种路径都不激活岗位', async () => {
  for (const root of [false, true]) {
    const { page, routes, activated } = switchPage(null, { root });
    await page.onContextTap(tap('current'));
    assert.deepEqual(routes, root ? ['back', 'portal'] : ['back']);
    assert.deepEqual(activated, []);
  }
});

test('角色或组织失效后刷新目录，显示一次拒绝原因，其他有效岗位仍可切换', async () => {
  for (const status of ['context_forbidden', 'org_access_denied']) {
    const { page, catalog, activated, modals, routes } = switchPage(async () => ({
      ...catalog,
      workContexts: catalog.workContexts.filter(row => row.contextId !== 'new'),
      organizations: catalog.organizations.filter(row => row.id !== 'org1')
    }), { async activate(id) { if (id === 'new') throw { status, statusCode: 403 }; } });
    page.onOrganizationTap(tap('org1'));
    await page.onContextTap(tap('new'));
    assert.equal(page.data.workContexts.some(row => row.contextId === 'new'), false);
    assert.equal(page.data.selection.contextId, 'current');
    assert.equal(page.data.switchingContextId, '');
    assert.equal(modals.length, 1);
    assert.ok(page.data.errorText);
    assert.equal(modals[0].content, page.data.errorText);
    assert.equal(modals[0].showCancel, false);
    assert.deepEqual(routes, []);
    await page.onContextTap(tap('other'));
    assert.deepEqual(activated, ['new', 'other']);
    assert.deepEqual(routes, ['portal']);
  }
});

test('失效后目录刷新也失败时不保留已撤销的岗位或组织，旧点击不再提交', async () => {
  for (const status of ['context_forbidden', 'org_access_denied']) {
    const { page, activated, modals, issues } = switchPage(async () => { throw new Error('offline'); }, {
      async activate() { throw { status, statusCode: 403 }; }
    });
    page.onOrganizationTap(tap('org1'));
    await page.onContextTap(tap('new'));
    assert.equal(page.data.catalogFailed, true);
    assert.equal(page.data.workContexts.some(row => row.contextId === 'new'), false);
    assert.equal(page.data.organizations.some(row => row.id === 'org1'), status !== 'org_access_denied');
    assert.equal(modals.length + issues.length, 1);
    await page.onContextTap(tap('new'));
    assert.deepEqual(activated, ['new']);
  }
});

test('隐藏和离开后到达的切换拒绝不再刷新目录或显示提示', async () => {
  for (const event of ['onHide', 'onUnload']) {
    let fail;
    let reads = 0;
    const { page, issues, modals } = switchPage(async () => { reads++; throw new Error('late'); }, {
      activate: () => new Promise((_, reject) => { fail = reject; })
    });
    const pending = page.onContextTap(tap('other'));
    page[event]();
    fail({ status: 'context_forbidden' });
    await pending;
    assert.equal(reads, 0);
    assert.equal(issues.length + modals.length, 0);
    assert.equal(page.data.errorText, '');
  }
});

test('角色变更后重新显示，即便刷新失败也不能继续使用上次的目录', async () => {
  const { page, activated } = switchPage(async () => { throw new Error('offline'); }, { changed: true });
  page.onShow();
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(page.data.catalogFailed, true);
  assert.equal(page.data.workContexts.length, 0);
  assert.equal(page.data.organizations.length, 0);
  assert.equal(page.data.draftOrganizationVisible, false);
  await page.onContextTap(tap('other'));
  assert.deepEqual(activated, []);
});

test('请求取消不弹错误，网络结果待确认只提示一次且不重复激活', async () => {
  const feedback = require(path.resolve(__dirname, '../../../../../locales/zh-CN/requestFeedback'));
  for (const cancelled of [true, false]) {
    const { page, activated, modals, routes } = switchPage(null, {
      async activate() { throw cancelled ? { status: 'request_cancelled' } : {}; }
    });
    await page.onContextTap(tap('other'));
    assert.deepEqual(activated, ['other']);
    assert.equal(page.data.switchingContextId, '');
    assert.equal(modals.length, cancelled ? 0 : 1);
    assert.deepEqual(routes, []);
    if (!cancelled) assert.equal(modals[0].content, feedback.writeResultUnknown);
  }
});
