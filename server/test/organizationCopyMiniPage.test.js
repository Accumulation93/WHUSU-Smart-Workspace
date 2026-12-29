'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const fs = require('node:fs');
const path = require('node:path');
const { createRequire } = require('node:module');

function harness(api, grantedCapabilities = ['venue.purposes.share', 'venue.purposes.receive', 'venue.activityRules.share', 'venue.activityRules.receive']) {
  const file = path.resolve(__dirname, '../../miniprogram/subpackages/org/pages/organizationCopy/organizationCopy.js');
  const localRequire = createRequire(file);
  let definition, epoch = 0;
  const scrolls = [], routes = [], keyboardListeners = new Set();
  const wxApi = { pageScrollTo(value) { scrolls.push(value); }, onKeyboardHeightChange(callback) { keyboardListeners.add(callback); }, offKeyboardHeightChange(callback) { keyboardListeners.delete(callback); } };
  const versions = new Map();
  vm.runInNewContext(fs.readFileSync(file, 'utf8'), {
    Page(value) { definition = value; }, wx: wxApi,
    require(name) {
      if (name.endsWith('/utils/trustedNavigation')) return {
        ...localRequire(name), reLaunchTrustedRoute: url => routes.push(url)
      };
      if (name.endsWith('/utils/authorizationAccess')) return { readCurrentAuthorizationAccess: async () => ({ mode: 'enforced', grantedCapabilities }) };
      if (name.endsWith('/utils/dialogKeyboard')) return require('./helpers/dialogKeyboardFixture')(localRequire.resolve(name), wxApi);
      if (name.endsWith('/utils/api')) return { callFunction: api, getErrorText: error => error.message, showShortToast() {}, createLocalError: message => new Error(message), createResultError: result => Object.assign(new Error(result.status), { code: result.status }) };
      if (name.endsWith('/utils/navigationBarMetrics')) return { getNavigationBarMetrics: () => ({ totalHeight: 88 }) };
      if (name.endsWith('/utils/orgSession')) return {
        consume: () => ({ snapshot: { role: 'admin' } }), getSnapshot: () => epoch, isCurrent: value => value === epoch,
        beginRequest(_page, key) { const version = (versions.get(key) || 0) + 1; versions.set(key, version); return { key, version, epoch }; },
        isRequestCurrent(_page, value) { return value.epoch === epoch && value.version === versions.get(value.key); },
        invalidateRequests() { epoch++; }
      };
      return localRequire(name);
    }
  }, { filename: file });
  const page = Object.assign({}, ...(definition.behaviors || []).map(behavior => behavior.methods), definition, { scrolls, routes, keyboardListeners, data: JSON.parse(JSON.stringify(definition.data)), setData(values) {
    for (const [key, value] of Object.entries(values)) {
      const parts = key.replace(/\[(\d+)\]/g, '.$1').split('.'); let target = this.data;
      for (const part of parts.slice(0, -1)) target = target[part];
      target[parts.at(-1)] = value;
    }
  } });
  page.onLoad(); page._active = true;
  return page;
}
test('组织复制无权限引导回门户，角色恢复授权后保留空列表入口', async () => {
  const template = fs.readFileSync(path.resolve(__dirname, '../../miniprogram/subpackages/org/pages/organizationCopy/organizationCopy.wxml'), 'utf8');
  assert.ok(template.includes('class="tabs-card workspace-primary-tabs" wx:if="{{tabs.length > 1}}"'));
  assert.ok(template.includes('wx:if="{{tabs.length === 1}}" class="permission-section-title">{{text[tab]}}'));
  const permissions = [], calls = [];
  const page = harness(async request => {
    calls.push(request.data.tab);
    return { status:'success', items:[], organizations:[], next:'' };
  }, permissions);
  const loading = page.load();
  assert.equal(page.data.loading, true);
  assert.equal(page.data.tabs.length, 0);
  await loading;
  assert.equal(page.data.notice, page.data.ui.forbidden);
  assert.equal(page.data.accessDenied, true);
  const denied = template.indexOf('wx:if="{{accessDenied}}"');
  const retry = template.indexOf('<button wx:else', denied);
  assert.ok(denied >= 0 && retry > denied);
  assert.ok(template.slice(denied, retry).includes('bindtap="goPortal"'));
  assert.ok(template.slice(retry).includes('bindtap="retry"'));
  page.goPortal();
  assert.deepEqual(page.routes, ['/subpackages/main/pages/portal/portal']);
  assert.equal(page.data.tabs.length, 0);
  assert.deepEqual(calls, []);
  permissions.push('venue.purposes.receive');
  await page.onShow();
  assert.equal(page.data.accessDenied, false);
  assert.deepEqual(Array.from(page.data.tabs), ['incoming']);
  assert.equal(page.data.tab, 'incoming');
  page.changeTab({currentTarget: {dataset: {tab: 'outgoing'}}});
  assert.equal(page.data.tab, 'incoming');
  assert.equal(page.data.ready, true);
  assert.equal(page.data.items.length, 0);
  assert.equal(page.data.notice, '');
  permissions.length = 0;
  await page.load();
  assert.equal(page.data.tabs.length, 0);
  assert.deepEqual(calls, ['incoming']);
});

test('组织复制工作区读取被拒和网络失败提供不同操作，失败后可重试', async () => {
  let count = 0;
  const page = harness(async () => {
    count++;
    if (count === 1) throw Object.assign(new Error('revoked'), {statusCode: 403});
    if (count === 2) throw new Error('offline');
    return {status:'success', items:[], next:''};
  });
  await page.load();
  assert.equal(page.data.accessDenied, true);
  assert.equal(page.data.tabs.length, 0);
  await page.onShow();
  assert.equal(page.data.accessDenied, false);
  assert.equal(page.data.notice, 'offline');
  await page.retry();
  assert.equal(page.data.ready, true);
  assert.equal(page.data.notice, '');
  assert.equal(count, 3);
});

function recipientPicker(page) {
  const file = path.resolve(__dirname, '../../miniprogram/components/scoring-object-picker/scoring-object-picker.js');
  const localRequire = createRequire(file);
  let definition;
  vm.runInNewContext(fs.readFileSync(file, 'utf8'), {
    Component(value) { definition = value; },
    require(name) { return name.endsWith('/dialogFocus') ? {} : localRequire(name); }
  }, {filename: file});
  assert.equal(page.data.organizationPicker, true);
  const properties = { visible: true, criterion: true, filteredBulk: true, allowClearAll: true,
    options: page.data.organizations, value: page.data.organizationPickerValue, departments: [] };
  const picker = { ...definition.methods, properties, data: { ...definition.data, ...properties }, setData: page.setData,
    triggerEvent(name, detail) {
      if (name === 'confirm') page.confirmOrganizations({detail});
      if (name === 'cancel') page.cancelOrganizations();
    } };
  definition.observers['visible,value'].call(picker, true, properties.value);
  return picker;
}
function confirmAllRecipients(page) {
  const picker = recipientPicker(page);
  picker.onPickerAction(tap({action: 'all'}));
  picker.confirmSelection();
}

const event = index => ({ currentTarget: { dataset: { index } } });

const tap = data => ({ currentTarget: { dataset: data } });
const clone = value => JSON.parse(JSON.stringify(value));
const tick = () => new Promise(resolve => setImmediate(resolve));
const source = (id, kind, name) => ({ id, kind, name, sourceRecordId: id, sourceRevision: 'a'.repeat(64), payload: { name } });
const incoming = () => ({ id: 'batch-a', version: 1, draftVersion: 1, legacy: false, state: 'available', enabled: true, sourceOrganizationName: 'Source', items: [source('one', 'venue.purposes', 'Meeting'), source('two', 'hr.departments', 'Office')] });

test('来源分页完整读尽，跨组全选和搜索保留选择，多组织分享只有一次写入', async () => {
  const calls = [];
  const page = harness(async ({ name, data }) => {
    calls.push({ name, data: clone(data) });
    if (name === 'getOrganizationConfigurationBatchWorkspace') {
      if (data.tab === 'outgoing') return { status: 'success', items: [] };
      return { status: 'success', items: data.after ? [source('two', 'hr.departments', 'Office')] : [source('one', 'venue.purposes', 'Meeting')], next: data.after ? '' : 'next', organizations: [{ id: 'org-a', name: 'Target A' }, { id: 'org-b', name: 'Target B' }] };
    }
    if (name === 'shareOrganizationConfigurationBatch') return { status: 'success', id: 'batch-a' };
    throw new Error(name);
  });
  await page.load(); assert.equal(page.data.groups.length, 2); assert.equal(page.data.next, '');
  page.selectVisible(tap({})); assert.equal(page.data.selectedCount, 2);
  page.search({ detail: { value: 'Meeting' } }); assert.equal(page.data.groups.length, 1); assert.equal(page.data.selectedCount, 2);
  page.startShare(tap({})); assert.equal(page.data.shareItems.length, 2);
  page.openOrganizations(); const picker = recipientPicker(page); picker.onPickerAction(tap({action: 'all'})); assert.equal(picker.data.selected.length, 2); assert.equal(page.data.targetCount, 0); picker.confirmSelection(); assert.equal(page.data.targetCount, 2);
  assert.equal(calls.filter(call => call.name === 'shareOrganizationConfigurationBatch').length, 0);
  await page.share();
  const writes = calls.filter(call => call.name === 'shareOrganizationConfigurationBatch');
  assert.equal(writes.length, 1); assert.equal(writes[0].data.items.length, 2); assert.deepEqual(writes[0].data.targetOrganizationIds, ['org-a', 'org-b']);
  assert.equal(page.data.tab, 'outgoing'); assert.equal(page.data.sharing, false);
});

test('重复点击当前分享页签保留搜索、只看已选和勾选，切到接收后重置', async () => {
  const calls = [];
  const page = harness(async ({ data }) => {
    calls.push(data.tab);
    return { status: 'success', items: data.tab === 'source' ? [source('one', 'venue.purposes', 'Meeting')] : [incoming()] };
  });
  await page.load();
  page.search({ detail: { value: 'Meeting' } });
  page.selectVisible(tap({}));
  page.toggleSelectedOnly();
  page.changeTab(tap({ tab: 'source' }));
  await tick();
  assert.deepEqual(calls, ['source']);
  assert.equal(page.data.query, 'Meeting');
  assert.equal(page.data.selectedOnly, true);
  assert.equal(page.data.groups[0].items[0].selected, true);
  page.changeTab(tap({ tab: 'incoming' }));
  await tick();
  assert.deepEqual(calls, ['source', 'incoming']);
  assert.equal(page.data.query, '');
  assert.equal(page.data.selectedOnly, false);
  assert.equal(page.data.selectedCount, 0);
  assert.equal(page.data.items.length, 1);
});

test('按分组搜索后分享成功，分享记录不沿用仅适用于来源的关键词', async () => {
  const page = harness(async ({ name, data }) => {
    if (name === 'shareOrganizationConfigurationBatch') return { status: 'success' };
    return data.tab === 'source'
      ? { status: 'success', items: [source('one', 'venue.purposes', 'Meeting')], organizations: [{ id: 'a', name: 'Target' }] }
      : { status: 'success', items: [incoming()] };
  });
  await page.load();
  page.search({ detail: { value: page.data.groups[0].name } });
  page.selectVisible(tap({}));
  page.toggleSelectedOnly();
  page.startShare(tap({}));
  page.openOrganizations();
  confirmAllRecipients(page);
  await page.share();
  assert.equal(page.data.tab, 'outgoing');
  assert.equal(page.data.query, '');
  assert.equal(page.data.items[0].id, 'batch-a');
  assert.equal(page.data.selectedCount, 0);
});

test('后台恢复接收草稿前复核页签权限，失权只读取仍有权限的目录', async () => {
  const capabilities = ['venue.purposes.receive', 'venue.purposes.share'], calls = [];
  const page = harness(async ({ name, data }) => {
    calls.push(name === 'prepareOrganizationConfigurationBatch' ? 'draft' : data.tab);
    if (name === 'prepareOrganizationConfigurationBatch') return prepared();
    return { status: 'success', items: data.tab === 'incoming' ? [incoming()] : [] };
  }, capabilities);
  page.setData({ tab: 'incoming' });
  await page.load();
  await page.openDraft(page.data.items[0]);
  assert.equal(page.data.detailReady, true);
  page.onHide();
  assert.equal(page.data.tabs.length, 0);
  await page.onShow();
  assert.equal(page.data.tab, 'incoming');
  assert.equal(page.data.detailReady, true);
  assert.equal(page.data.loading, false);
  page.onHide();
  capabilities.shift();
  await page.onShow();
  assert.deepEqual(Array.from(page.data.tabs), ['source', 'outgoing']);
  assert.equal(page.data.tab, 'source');
  assert.equal(page.data.batchDraft, null);
  assert.equal(page.data.ready, true);
  assert.deepEqual(calls, ['incoming', 'draft', 'draft', 'source']);
});

test('分享权限撤销后只显示可接收的批次，重新取得权限不恢复旧选择', async () => {
  const permissions = ['venue.purposes.share'];
  const page = harness(async ({ data }) => ({ status: 'success',
    items: data.tab === 'source' ? [source('one', 'venue.purposes', 'Meeting')] : [incoming()] }), permissions);
  await page.load();
  page.search({ detail: { value: page.data.groups[0].name } });
  page.selectVisible(tap({}));
  permissions[0] = 'venue.purposes.receive';
  await page.load();
  assert.equal(page.data.tab, 'incoming');
  assert.equal(page.data.items.length, 1);
  assert.equal(page.data.groups.length, 0);
  assert.equal(page.data.selectedCount, 0);
  permissions.length = 0;
  await page.load();
  assert.equal(page.data.items.length, 0);
  assert.equal(page.data.tabs.length, 0);
  permissions.push('venue.purposes.share');
  await page.retry();
  assert.equal(page.data.groups[0].items[0].selected, false);
});

test('分享后记录读取失败，迟到的搜索不按批次解析来源，重试只读记录', async () => {
  let failed = true, writes = 0;
  const page = harness(async ({ name, data }) => {
    if (name === 'shareOrganizationConfigurationBatch') { writes++; return { status: 'success' }; }
    if (data.tab === 'source') return { status: 'success', items: [source('one', 'venue.purposes', 'Meeting')], organizations: [{ id: 'a', name: 'Target' }] };
    if (failed) throw new Error('network');
    return { status: 'success', items: [incoming()] };
  });
  await page.load();
  page.selectVisible(tap({}));
  page.startShare(tap({}));
  page.openOrganizations();
  confirmAllRecipients(page);
  await page.share();
  assert.equal(page.data.ready, false);
  assert.equal(page.data.notice, 'network');
  page.search({ detail: { value: 'obsolete' } });
  assert.equal(page.data.query, '');
  assert.equal(page.data.items.length, 0);
  failed = false;
  await page.retry();
  assert.equal(page.data.items[0].id, 'batch-a');
  assert.equal(writes, 1);
});

test('列表就绪后显示筛选，只看已选使用共享短选项和真实按下状态', () => {
  const markup = fs.readFileSync(path.resolve(__dirname, '../../miniprogram/subpackages/org/pages/organizationCopy/organizationCopy.wxml'), 'utf8');
  assert.ok(markup.includes('<block wx:elif="{{tabs.length && ready}}">'));
  const toggle = markup.split('\n').find(line => line.includes('bindtap="toggleSelectedOnly"'));
  assert.ok(toggle.includes('ui-choice') && toggle.includes("selectedOnly && !busy && !loading ? 'is-selected' : ''"));
  assert.ok(toggle.includes('aria-pressed="{{selectedOnly}}"'));
});

test('单项快捷分享不覆盖多选草稿，取消后选择仍然保留', async () => {
  const page = harness(async () => ({ status: 'success', items: [source('one', 'venue.purposes', 'Meeting'), source('two', 'hr.departments', 'Office')], organizations: [] }));
  await page.load(); page.selectVisible(tap({}));
  page.startShare(tap({ key: 'venue.purposes:one' })); assert.equal(page.data.shareItems.length, 1);
  page.cancelShare(); assert.equal(page.data.selectedCount, 2); assert.equal(page.data.sharing, false);
});

test('分享配置逐项展开结构详情，选择组织返回保留展开且不改变分享参数', async () => {
  const calls = [];
  const first = Object.assign(source('one', 'venue.purposes', 'Meeting'), { payload: { text: 'Meeting', sortOrder: 0 } });
  const second = source('two', 'hr.departments', 'Office');
  const page = harness(async ({ name, data }) => {
    calls.push({ name, data: clone(data) });
    if (name === 'shareOrganizationConfigurationBatch') return { status: 'success', id: 'batch-a' };
    return { status: 'success', items: data.tab === 'outgoing' ? [] : [first, second], organizations: [{ id: 'target', name: 'Target' }] };
  });
  await page.load(); page.selectVisible(tap({})); page.startShare(tap({}));
  assert.equal(page.data.shareItems.every(item => !item.expanded), true);
  page.toggleShareConfiguration(event(0));
  assert.equal(page.data.shareItems[0].expanded, true); assert.equal(page.data.shareItems[1].expanded, false);
  assert.ok(page.data.shareItems[0].preview.sections.some(section => section.rows.some(row => row.values.includes('0'))));
  page.openOrganizations(); page.confirmOrganizations({ detail: { ids: ['target'] } });
  assert.equal(page.data.shareItems[0].expanded, true); assert.equal(page.data.targetCount, 1);
  page.data.busy = true; page.toggleShareConfiguration(event(0)); assert.equal(page.data.shareItems[0].expanded, true); page.data.busy = false;
  assert.equal(calls.filter(call => call.name === 'shareOrganizationConfigurationBatch').length, 0);
  await page.share();
  const write = calls.find(call => call.name === 'shareOrganizationConfigurationBatch');
  assert.deepEqual(write.data.items, [first, second].map(item => ({ kind: item.kind, sourceRecordId: item.id, sourceRevision: item.sourceRevision })));
  assert.deepEqual(write.data.targetOrganizationIds, ['target']);
  assert.equal(page.scrolls.length, 0);
});

test('分享入口与组织弹窗全程保持背景，取消草稿不写回，确认零项清空', async () => {
  const calls = [];
  const page = harness(async ({ name, data }) => { calls.push({ name, data: clone(data) }); return { status: 'success', items: [source('one', 'venue.purposes', 'Meeting')], organizations: [{ id: 'target', name: 'Target' }] }; });
  await page.load(); page.selectVisible(tap({})); page.search({ detail: { value: 'Meeting' } });
  const scrollCount = page.scrolls.length, groups = clone(page.data.groups);
  page.startShare(tap({})); page.openOrganizations(); const draft = recipientPicker(page); draft.onPickerAction(tap({action: 'all'}));
  assert.equal(page.data.targetCount, 0); draft.cancelSelection(); assert.equal(page.data.targetCount, 0); assert.equal(page.data.sharing, true);
  page.openOrganizations(); confirmAllRecipients(page); assert.equal(page.data.targetCount, 1);
  page.openOrganizations(); const clear = recipientPicker(page); clear.onPickerAction(tap({action: 'clearAll'})); clear.cancelSelection(); assert.equal(page.data.targetCount, 1);
  page.openOrganizations(); page.confirmOrganizations({detail: {ids: []}}); assert.equal(page.data.targetCount, 0);
  assert.equal(page.data.organizationPicker, false); assert.equal(page.data.sharing, true);
  assert.deepEqual(clone(page.data.groups), groups); assert.equal(page.data.query, 'Meeting');
  page.cancelShare(); assert.equal(page.data.selectedCount, 1); assert.equal(page.data.query, 'Meeting');
  assert.equal(page.scrolls.length, scrollCount); assert.equal(calls.filter(call => call.name !== 'getOrganizationConfigurationBatchWorkspace').length, 0);
});

test('最终分享直接一次写入，处理中冻结配置和目标并禁止再次提交', async () => {
  let release; const writes = [];
  const page = harness(async ({ name, data }) => {
    if (name === 'shareOrganizationConfigurationBatch') { writes.push(clone(data)); return new Promise(resolve => { release = resolve; }); }
    return { status: 'success', items: data.tab === 'source' ? [source('one', 'venue.purposes', 'Meeting')] : [incoming()], organizations: [{ id: 'target', name: 'Target' }] };
  });
  await page.load(); page.startShare(tap({ key: 'venue.purposes:one' })); page.openOrganizations(); confirmAllRecipients(page);
  const pending = page.share(); assert.equal(page.data.confirmation, null); assert.equal(page.data.busy, true);
  page.data.shareItems[0].sourceRevision = 'b'.repeat(64); page._targets = {};
  page.cancelShare(); page.openOrganizations(); await page.share();
  assert.equal(page.data.sharing, true); assert.equal(page.data.organizationPicker, false); assert.equal(writes.length, 1);
  assert.equal(writes[0].items[0].sourceRevision, 'a'.repeat(64)); assert.deepEqual(writes[0].targetOrganizationIds, ['target']);
  release({ status: 'success' }); await pending; assert.equal(page.data.sharing, false); assert.equal(page.data.items[0].id, 'batch-a');
});

test('撤销确认展示该批配置与接收组织，取消不跳页且不发送请求', async () => {
  const calls = [];
  const page = harness(async ({ name }) => {
    calls.push(name); return { status: 'success', items: [{ ...incoming(), targetOrganizations: [{ id: 'target', name: 'Target', state: 'applied' }] }] };
  });
  page.setData({ tab: 'outgoing' }); await page.load(); page.revoke(event(0));
  assert.equal(page.data.confirmationDanger, true); assert.equal(page.data.confirmation.items.length, 2);
  assert.equal(page.data.confirmation.organizations[0].name, 'Target'); assert.equal(page.data.items.length, 1);
  assert.equal(page.scrolls.length, 0); page.cancelConfirmation();
  assert.equal(page.data.tab, 'outgoing'); assert.equal(page.data.items.length, 1);
  assert.deepEqual(calls, ['getOrganizationConfigurationBatchWorkspace']);
});

test('组织选择仅接受当前名册，拒绝错误回调与迟到确认，保留分享草稿和请求号', async () => {
  const page = harness(async () => ({ status: 'success', items: [source('one', 'venue.purposes', 'Meeting')],
    organizations: [{id: 'a', name: 'First'}, {id: 'b', name: 'Second'}] }));
  await page.load();
  page.startShare(tap({key: 'venue.purposes:one'}));
  page.openOrganizations();
  page.confirmOrganizations({detail: {ids: ['b', 'a', 'b']}});
  assert.deepEqual(Array.from(page.data.selectedOrganizations, org => org.id), ['a', 'b']);
  page._shareRequest = 'request';
  page.openOrganizations();
  assert.deepEqual(Array.from(page.data.organizationPickerValue), ['a', 'b']);
  for (const detail of [{}, {ids: ['a', 'unknown']}]) {
    page.confirmOrganizations({detail});
    assert.equal(page.data.organizationPicker, true);
    assert.equal(page.data.targetCount, 2);
  }
  page.confirmOrganizations({detail: {ids: ['b', 'a']}});
  assert.equal(page._shareRequest, 'request');
  page.confirmOrganizations({detail: {ids: []}});
  assert.equal(page.data.targetCount, 2);
  page.openOrganizations();
  page.confirmOrganizations({detail: {ids: ['b']}});
  assert.equal(page._shareRequest, null);
  page.openOrganizations();
  page._shareSnapshot = 'stale';
  page.confirmOrganizations({detail: {ids: ['a']}});
  assert.equal(page.data.selectedOrganizations[0].id, 'b');
  page.onHide();
  page.confirmOrganizations({detail: {ids: ['a']}});
  assert.equal(page.data.organizationPickerValue.length, 0);
  assert.equal(page.data.targetCount, 0);
});

test('全选切换只影响当前结果，清空已选移除筛选外配置和组织', async () => {
  const page = harness(async () => ({ status: 'success', items: [source('one', 'venue.purposes', 'One'), source('two', 'venue.purposes', 'Two')], organizations: [{ id: 'a', name: 'Alpha' }, { id: 'b', name: 'Beta' }] }));
  await page.load(); page.selectVisible(tap({})); assert.equal(page.data.allVisibleSelected, true);
  page.search({ detail: { value: 'One' } }); page.selectVisible(tap({ clear: page.data.allVisibleSelected }));
  assert.equal(page.data.selectedCount, 1); assert.equal(page.data.allVisibleSelected, false);
  page.clearSelection(); assert.equal(page.data.selectedCount, 0);
  page.search({ detail: { value: '' } }); page.startShare(tap({ key: 'venue.purposes:one' })); page.openOrganizations();
  const picker = recipientPicker(page);
  picker.onPickerAction(tap({action: 'all'}));
  assert.deepEqual(Array.from(picker.data.selected), ['a', 'b']);
  picker.onKeywordInput({detail: {value: 'Alpha'}});
  picker.onPickerAction(tap({action: 'clear'}));
  assert.deepEqual(Array.from(picker.data.selected), ['b']);
  assert.equal(page.data.targetCount, 0);
  picker.onPickerAction(tap({action: 'clearAll'}));
  assert.equal(picker.data.selected.length, 0);
  picker.confirmSelection();
  assert.equal(page.data.targetCount, 0);
});

test('接收搜索命中单项仍保留全批，展开不按配置类型拆分', async () => {
  const page = harness(async () => ({ status: 'success', items: [incoming()] }));
  page.setData({ tab: 'incoming' }); await page.load(); page.search({ detail: { value: 'Office' } });
  assert.equal(page.data.items.length, 1); assert.equal(page.data.items[0].items.length, 2);
  page.toggleBatch(tap({ id: 'batch-a', legacy: false })); assert.equal(page.data.items[0].expanded, true);
  assert.equal(page.data.items[0].items[0].name, 'Meeting');
});

test('批次内容先展示类别，再逐项展开详情，管理入口保留原始配置索引', () => {
  const file = path.resolve(__dirname, '../../miniprogram/subpackages/org/components/configuration-tree/configuration-tree.js');
  const localRequire = createRequire(file);
  let definition;
  vm.runInNewContext(fs.readFileSync(file, 'utf8'), { Component(value) { definition = value; }, require: localRequire }, { filename: file });
  const events = [];
  const component = Object.assign({}, definition.methods, {
    data: { groups: [], disabled: false },
    setData(values) {
      for (const [key, value] of Object.entries(values)) {
        const parts = key.replace(/\[(\d+)\]/g, '.$1').split('.'); let target = this.data;
        for (const part of parts.slice(0, -1)) target = target[part];
        target[parts.at(-1)] = value;
      }
    },
    triggerEvent(name, detail) { events.push({ name, detail }); }
  });
  const items = [source('one', 'venue.purposes', 'One'), source('two', 'hr.departments', 'Two'), source('three', 'venue.purposes', 'Three')].map(item => ({ ...item, kindName: item.kind }));
  definition.observers.items.call(component, items);
  assert.equal(component.data.groups.length, 2);
  assert.equal(component.data.groups.every(group => !group.expanded && group.items.every(item => !item.expanded)), true);
  component.toggleCategory(tap({ groupIndex: 0 }));
  assert.equal(component.data.groups[0].expanded, true); assert.equal(component.data.groups[1].expanded, false);
  assert.equal(component.data.groups[0].items.every(item => !item.expanded), true);
  component.toggleConfiguration(tap({ groupIndex: 0, index: 1 }));
  assert.equal(component.data.groups[0].items[1].expanded, true); assert.equal(component.data.groups[0].items[0].expanded, false);
  component.edit(tap({ itemIndex: component.data.groups[0].items[1].itemIndex }));
  assert.equal(events[0].name, 'edit'); assert.equal(events[0].detail.itemIndex, 2);
  component.data.disabled = true; component.toggleConfiguration(tap({ groupIndex: 0, index: 1 })); component.edit(tap({ itemIndex: 2 }));
  assert.equal(component.data.groups[0].items[1].expanded, true); assert.equal(events.length, 1);
});

test('分享与撤销使用同一标准弹窗，背景页面不被确认条件替换', () => {
  const template = fs.readFileSync(path.resolve(__dirname, '../../miniprogram/subpackages/org/pages/organizationCopy/organizationCopy.wxml'), 'utf8');
  assert.ok(template.includes('<viewport-portal wx:if="{{confirmation}}">'));
  assert.ok(template.includes('sharing || organizationPicker || picker || confirmation'));
  assert.ok(template.includes('<viewport-portal wx:if="{{sharing && !organizationPicker}}">'));
  assert.ok(!template.includes('wx:elif="{{sharing}}"'));
  const picker = require('../../scripts/lib/miniprogramSource').readMarkup(path.resolve(__dirname, '../../miniprogram/components/scoring-object-picker/scoring-object-picker.wxml'));
  assert.ok(picker.includes('adjust-position="{{false}}"'));
  assert.ok(template.includes('--kb-height:'));
  assert.ok(template.includes('<scoring-object-picker visible="{{organizationPicker}}"'));
  assert.ok(template.includes('filtered-bulk="{{true}}" allow-clear-all="{{true}}"'));
  assert.ok(template.includes('bindconfirm="confirmOrganizations"'));
  assert.ok(!template.includes('visibleOrganizations'));
  assert.ok(picker.includes('confirmSelection'));
  assert.ok(template.includes('ui-dialog-shell--grid'));
  assert.ok(template.includes('ui-dialog-scroll--natural'));
  assert.ok(template.includes('confirmation.items')); assert.ok(template.includes('confirmation.organizations'));
  assert.ok(!template.includes('<view wx:if="{{confirmation}}" class="permission-card'));
  assert.ok(template.includes('<configuration-tree items="{{item.items}}"'));
});

function prepared(batch = incoming(), candidates = () => ({ references: [], choices: {} }), mappings = () => ({})) {
  return { status: 'success', batch: { ...batch, shareAvailable: batch.enabled },
    editors: batch.items.map(item => ({ itemId: item.id, candidates: candidates(item), references: mappings(item) })) };
}

test('没有缺项时一次点击整批复制，只发一个写请求并返回接收列表', async () => {
  const calls = []; let applied = false;
  const page = harness(async ({ name, data }) => {
    calls.push({ name, data: clone(data) });
    if (name === 'getOrganizationConfigurationBatchWorkspace') return { status: 'success', items: [{ ...incoming(), state: applied ? 'applied' : 'available' }] };
    if (name === 'prepareOrganizationConfigurationBatch') return prepared();
    if (name === 'copyOrganizationConfigurationBatch') { applied = true; return { status: 'success', id: 'batch-a' }; }
    throw new Error(name);
  });
  page.setData({ tab: 'incoming' }); await page.load(); await page.receive(event(0));
  const writes = calls.filter(call => call.name === 'copyOrganizationConfigurationBatch');
  assert.equal(writes.length, 1); assert.equal(writes[0].data.items.length, 2);
  assert.equal(page.data.tab, 'incoming'); assert.equal(page.data.items[0].state, 'applied');
  assert.equal(page.data.batchDraft, null); assert.equal(page.data.confirmation, null);
  assert.deepEqual(Array.from(page.data.tabs), ['source', 'incoming', 'outgoing']);
});

test('同批自动关联不显示核对，只有目标场地缺项需要一次选择', async () => {
  const calls = [];
  const page = harness(async ({ name, data }) => {
    calls.push({ name, data: clone(data) });
    if (name === 'getOrganizationConfigurationBatchWorkspace') return { status: 'success', items: [incoming()] };
    if (name === 'prepareOrganizationConfigurationBatch') return prepared(incoming(), item => item.id === 'one'
      ? { references: [{ token: 'venueId', kind: 'venue', label: 'Venue' }], choices: { venue: [{ id: 'target', name: 'Target' }] } }
      : { references: [{ token: 'departmentId', kind: 'department', label: 'Department' }], choices: { department: [{ id: 'batch:one', name: 'Department' }] } }, item => item.id === 'two' ? { departmentId: 'batch:one' } : {});
    if (name === 'copyOrganizationConfigurationBatch') return { status: 'success', id: 'batch-a' };
    throw new Error(name);
  });
  page.setData({ tab: 'incoming' }); await page.load(); await page.receive(event(0));
  assert.equal(calls.filter(call => call.name === 'copyOrganizationConfigurationBatch').length, 0);
  assert.equal(page.data.detailItems[0].hasMissingReferences, true); assert.equal(page.data.detailItems[1].hasMissingReferences, false);
  page.chooseReference({ ...tap({ itemIndex: 0, index: 0 }), detail: { value: 0 } });
  assert.equal(page.data.complete, true); await page.applyDraft();
  const writes = calls.filter(call => call.name === 'copyOrganizationConfigurationBatch');
  assert.equal(writes.length, 1); assert.deepEqual(writes[0].data.items, [{ itemId: 'one', references: { venueId: 'target' } }, { itemId: 'two', references: { departmentId: 'batch:one' } }]);
  assert.equal(page.data.confirmation, null);
});

test('隐藏页面使旧写入回调失效，不能恢复资料或解除新操作锁', async () => {
  let release; const waiting = new Promise(resolve => { release = resolve; }); const page = harness(async () => waiting);
  page.prepare('share', 'shareOrganizationConfigurationBatch', { items: [] }, { items: [], organizations: [] }); const pending = page.confirm();
  page.onHide(); page._active = true; page.setData({ busy: true }); release({ status: 'success' }); await pending;
  assert.equal(page.data.busy, true); assert.equal(page.data.batchDraft, null); assert.equal(page.data.items.length, 0);
});

test('分享结果未知时解除确认，重试只读取分享记录并保留原选择和请求号', async () => {
  const calls = [];
  const page = harness(async ({ name, data }) => {
    calls.push({ name, data: clone(data) });
    if (name === 'shareOrganizationConfigurationBatch') throw new Error('network');
    return { status: 'success', items: data.tab === 'source' ? [source('one', 'venue.purposes', 'Meeting')] : [incoming()], organizations: [{ id: 'org-a', name: 'Target A' }] };
  });
  await page.load(); page.selectVisible(tap({})); page.startShare(tap({})); page.openOrganizations(); confirmAllRecipients(page); await page.share();
  const request = page._shareRequest;
  assert.equal(page.data.confirmation, null); assert.equal(page.mutationLocked(), false); assert.equal(page.data.shareUnknown, true); await page.share();
  await page.retry();
  assert.equal(page.data.tab, 'outgoing'); assert.equal(page.data.sharing, false); assert.equal(page.data.items.length, 1);
  assert.equal(page._shareRequest, request); assert.equal(page._selected['venue.purposes:one'], true); assert.equal(page._targets['org-a'], true);
  assert.equal(calls.filter(call => call.name === 'shareOrganizationConfigurationBatch').length, 1);
});

test('复制结果未知时只读刷新接收列表，不重发写入', async () => {
  const calls = [];
  const page = harness(async ({ name, data }) => {
    calls.push({ name, data: clone(data) });
    if (name === 'prepareOrganizationConfigurationBatch') return prepared();
    if (name === 'copyOrganizationConfigurationBatch') throw new Error('network');
    return { status: 'success', items: [incoming()] };
  });
  page.setData({ tab: 'incoming' }); await page.load(); await page.receive(event(0));
  assert.equal(page.data.notice, 'network'); await page.applyDraft(); await page.retry();
  assert.equal(page.data.tab, 'incoming'); assert.equal(page.data.batchDraft, null);
  assert.equal(calls.filter(call => call.name === 'copyOrganizationConfigurationBatch').length, 1);
});

test('人员与岗位沿用共享选择器，确认清空立即使整批不可提交', async () => {
  const page = harness(async () => prepared(incoming(), () => ({ references: [{ token: 'person', kind: 'person', label: 'Member' }], people: [{ id: 'person-a', personId: 'person-a', name: 'Member' }], choices: {} })));
  await page.openDraft({ id: 'batch-a' });
  page.openPicker(tap({ itemIndex: 0, index: 0 })); assert.equal(page.data.picker.level, 'person'); page.confirmPicker({ detail: { keys: ['person-a'] } });
  page.openPicker(tap({ itemIndex: 1, index: 0 })); page.confirmPicker({ detail: { keys: ['person-a'] } }); assert.equal(page.data.complete, true);
  page.openPicker(tap({ itemIndex: 0, index: 0 })); page.confirmPicker({ detail: { keys: [] } }); assert.equal(page.data.complete, false);
});

test('性质是否必填遵循后端准备结果，前端不猜测空集合含义', async () => {
  let missing = false;
  const page = harness(async () => prepared({ ...incoming(), items: [{ id: 'identity', kind: 'hr.identities', payload: { name: 'Member', natureReferences: [] } }] },
    () => ({ requiresNatureSelection: missing, choices: { nature: [{ id: 'nature', name: 'Nature' }] } }), () => ({ natureIds: [], natureMapping: {} })));
  await page.openDraft({ id: 'batch-a' }); assert.equal(page.data.complete, true); assert.equal(page.data.detailItems[0].hasMissingReferences, false);
  missing = true; await page.openDraft({ id: 'batch-a' }); assert.equal(page.data.complete, false);
  page.toggleLegacyNature(tap({ itemIndex: 0, id: 'nature' })); assert.equal(page.data.complete, true);
});

test('候选准备不完整时阻止整批复制', async () => {
  const page = harness(async () => ({ status: 'success', batch: { ...incoming(), shareAvailable: true }, editors: [] }));
  await page.openDraft({ id: 'batch-a' }); assert.equal(page.data.detailReady, false); assert.equal(page.data.complete, false);
  await page.applyDraft(); assert.equal(page.data.confirmation, null);
});

test('只读刷新保留有效人工选择，失效候选清空并阻止整批提交', async () => {
  let valid = true;
  const page = harness(async () => prepared(incoming(), () => ({ references: [{ token: 'departmentId', kind: 'department', label: 'Department' }], choices: { department: valid ? [{ id: 'dep', name: 'Department' }] : [] } })));
  await page.openDraft({ id: 'batch-a' });
  page.chooseReference({ ...tap({ itemIndex: 0, index: 0 }), detail: { value: 0 } });
  page.chooseReference({ ...tap({ itemIndex: 1, index: 0 }), detail: { value: 0 } });
  await page.retry(); assert.equal(page.data.complete, true);
  valid = false; await page.retry(); assert.equal(page.data.complete, false); assert.equal(page.applicationItems()[0].references.departmentId, undefined);
});

test('接收待复制筛选合并旧草稿且没有独立副本、预览或启用操作', async () => {
  const page = harness(async () => ({ status: 'success', items: [incoming(), { ...incoming(), id: 'old', state: 'draft' }, { ...incoming(), id: 'done', state: 'applied' }] }));
  page.setData({ tab: 'incoming' }); await page.load(); page.changeStatus({ detail: { value: 1 } });
  assert.equal(page.data.items.length, 2); assert.equal(page.data.statuses.length, 4);
  const template = fs.readFileSync(path.resolve(__dirname, '../../miniprogram/subpackages/org/pages/organizationCopy/organizationCopy.wxml'), 'utf8');
  assert.ok(!template.includes('batchText.preview')); assert.ok(!template.includes('bindtap="enableCopy"')); assert.ok(!template.includes("tab === 'drafts'"));
});

test('超额全选保持完整选择，提前说明上限且不发送任何分享写入', async () => {
  let writes = 0;
  const page = harness(async ({ name }) => {
    if (name !== 'getOrganizationConfigurationBatchWorkspace') { writes++; throw new Error('unexpected write'); }
    return { status: 'success', items: [source('one', 'venue.purposes', 'One'), source('two', 'venue.purposes', 'Two')], maxItems: 1, maxTargets: 1, organizations: [{ id: 'a', name: 'A' }, { id: 'b', name: 'B' }] };
  });
  await page.load(); page.selectVisible(tap({})); page.startShare(tap({})); assert.equal(page.data.selectedCount, 2); assert.equal(page.data.sharing, false); assert.match(page.data.notice, /1 项/);
  page.startShare(tap({ key: 'venue.purposes:one' })); page.openOrganizations(); confirmAllRecipients(page); await page.share(); assert.equal(page.data.targetCount, 2); assert.equal(page.data.confirmation, null); assert.match(page.data.notice, /1 个/); assert.equal(writes, 0);
});


test('同名拒绝显示具体配置且保留必要选择，不冒充未知写入', async () => {
  const page = harness(async ({ name }) => {
    if (name === 'prepareOrganizationConfigurationBatch') return prepared();
    if (name === 'copyOrganizationConfigurationBatch') throw Object.assign(new Error('duplicate'), { code: 'config_copy_duplicate', data: { copyItem: { kind: 'venue.purposes', name: 'Meeting' } } });
    return { status: 'success', items: [incoming()] };
  });
  page.setData({ tab: 'incoming' }); await page.load(); await page.receive(event(0));
  assert.equal(page.data.copyErrorItem.name, 'Meeting'); assert.equal(page._writeRecovery, null);
  assert.equal(page._batch.items.length, 2); assert.equal(page.data.complete, true);
});

for (const status of ['internal_error', 'server_error', 'network_failed']) test('分享未知状态保留原请求并只读恢复：' + status, async () => {
  const writes = []; let revision = 'a'.repeat(64), succeed = false;
  const page = harness(async ({ name, data }) => {
    if (name === 'shareOrganizationConfigurationBatch') { writes.push(clone(data)); return { status: succeed ? 'success' : status }; }
    return { status: 'success', items: data.tab === 'source' ? [{ ...source('one', 'venue.purposes', 'Meeting'), sourceRevision: revision }] : [incoming()], organizations: [{ id: 'target', name: 'Target' }] };
  });
  await page.load(); page.startShare(tap({ key: 'venue.purposes:one' })); page.openOrganizations(); confirmAllRecipients(page); await page.share();
  assert.equal(page.data.shareUnknown, true); page.openOrganizations(); assert.equal(page.data.organizationPicker, false); await page.share(); assert.equal(writes.length, 1);
  revision = 'b'.repeat(64); await page.retry(); assert.equal(writes.length, 1); page.changeTab(tap({ tab: 'source' })); await tick();
  assert.equal(page.data.sharing, true); assert.equal(page.data.shareItems[0].sourceRevision, 'a'.repeat(64)); assert.equal(page.data.targetCount, 1);
  succeed = true; await page.share(); assert.equal(writes.length, 2); assert.deepEqual(writes[0], writes[1]);
  assert.equal(page.data.sharing, false); assert.equal(page.data.items[0].id, 'batch-a');
});

test('明确业务拒绝保留分享编辑，修改目标生成新请求而非沿用旧参数', async () => {
  const writes = [];
  const page = harness(async ({ name, data }) => {
    if (name === 'shareOrganizationConfigurationBatch') { writes.push(clone(data)); return { status: 'config_copy_conflict' }; }
    return { status: 'success', items: [source('one', 'venue.purposes', 'Meeting')], organizations: [{ id: 'a', name: 'A' }, { id: 'b', name: 'B' }] };
  });
  await page.load(); page.startShare(tap({ key: 'venue.purposes:one' })); page.openOrganizations(); page.confirmOrganizations({ detail: { ids: ['a'] } }); await page.share();
  assert.equal(page.data.shareUnknown, false); assert.equal(page.data.sharing, true); assert.equal(page.data.notice, 'config_copy_conflict');
  await page.share(); assert.equal(writes[0].requestId, writes[1].requestId);
  page.openOrganizations(); page.confirmOrganizations({ detail: { ids: ['a', 'b'] } }); await page.share();
  assert.notEqual(writes[1].requestId, writes[2].requestId); assert.deepEqual(writes[2].targetOrganizationIds, ['a', 'b']);
});

test('关闭未知结果后相同参数仍用原请求号，隐藏释放键盘与弹窗并清除组织上下文', async () => {
  const writes = [];
  const page = harness(async ({ name, data }) => {
    if (name === 'shareOrganizationConfigurationBatch') { writes.push(clone(data)); throw new Error('network'); }
    return { status: 'success', items: [source('one', 'venue.purposes', 'Meeting')], organizations: [{ id: 'a', name: 'A' }] };
  });
  const open = () => { page.startShare(tap({ key: 'venue.purposes:one' })); page.openOrganizations(); confirmAllRecipients(page); };
  await page.load(); open(); await page.share(); page.cancelShare(); open(); await page.share(); assert.deepEqual(writes[0], writes[1]);
  assert.equal(page.keyboardListeners.size, 1); for (const listener of page.keyboardListeners) listener({ height: 260 }); assert.equal(page.data.dialogKeyboardHeight, 260);
  page.onHide(); assert.equal(page.keyboardListeners.size, 0); assert.equal(page.data.dialogKeyboardHeight, 0); assert.equal(page.data.sharing, false); assert.equal(page.data.organizationPicker, false); assert.equal(Object.keys(page._shareRequestIds).length, 0);
  page.onShow(); await tick(); assert.equal(page.keyboardListeners.size, 1); page.onUnload(); assert.equal(page.keyboardListeners.size, 0);
});

test('分享和组织切换只定位弹窗正文，入口与退出清空定位目标', async () => {
  const page = harness(async () => ({ status: 'success', items: [source('one', 'venue.purposes', 'Meeting')], organizations: [{ id: 'a', name: 'A' }] }));
  await page.load(); page.startShare(tap({ key: 'venue.purposes:one' })); assert.equal(page.data.shareScrollTarget, '');
  page.openOrganizations(); assert.equal(page.data.shareScrollTarget, ''); assert.equal(page.data.organizationPicker, true);
  page.cancelOrganizations(); assert.equal(page.data.shareScrollTarget, 'copy-recipient-field');
  page.openOrganizations(); confirmAllRecipients(page); assert.equal(page.data.shareScrollTarget, 'copy-recipient-field');
  page.cancelShare(); assert.equal(page.data.shareScrollTarget, ''); page.startShare(tap({ key: 'venue.purposes:one' })); assert.equal(page.data.shareScrollTarget, '');
  page.openOrganizations(); page.clear(); assert.equal(page.data.shareScrollTarget, ''); assert.equal(page.scrolls.length, 0);
  const template = fs.readFileSync(path.resolve(__dirname, '../../miniprogram/subpackages/org/pages/organizationCopy/organizationCopy.wxml'), 'utf8');
  assert.ok(template.includes('scroll-into-view="{{shareScrollTarget}}"'));
  assert.ok(template.includes('keyword-placeholder="{{batchText.searchOrganizations}}"')); assert.ok(template.includes('id="copy-recipient-field"'));
});

test('来源卡片详情独立展开，筛选勾选和取消分享保留，失效来源及上下文清除', async () => {
  let rows = [source('same', 'hr.departments', 'Department'), source('same', 'venue.purposes', 'Meeting')]; const calls = [];
  const page = harness(async ({ name }) => { calls.push(name); return { status: 'success', items: rows, organizations: [] }; });
  await page.load(); const key = 'hr.departments:same', find = () => page.data.groups.flatMap(group => group.items).find(item => item.key === key);
  assert.equal(find().expanded, false); page.toggleSourceConfiguration(tap({ key }));
  assert.equal(find().expanded, true); assert.equal(page.data.groups[1].items[0].expanded, false); assert.equal(page.data.selectedCount, 0);
  assert.equal(page.data.sharing, false); assert.equal(page.data.confirmation, null);
  assert.equal(find().preview.sections[0].rows.find(row => row.key === 'name').values[0], 'Department');
  page.search({ detail: { value: 'Meeting' } }); assert.equal(find(), undefined); page.search({ detail: { value: '' } }); assert.equal(find().expanded, true);
  page.toggleItem(tap({ key })); assert.equal(page.data.selectedCount, 1); assert.equal(find().expanded, true);
  page.startShare(tap({ key })); page.cancelShare(); assert.equal(find().expanded, true); assert.equal(find().selected, true);
  page.noop(); assert.equal(find().selected, true); page.toggleSourceConfiguration(tap({ key })); assert.equal(find().expanded, false); assert.equal(find().selected, true);
  page.toggleSourceConfiguration(tap({ key })); page.toggleSourceConfiguration(tap({ key: 'unknown' })); assert.equal(Object.keys(page._sourceExpanded).length, 1);
  page.setData({ busy: true }); page.toggleSourceConfiguration(tap({ key })); assert.equal(find().expanded, true); page.setData({ busy: false });
  rows = [rows[1]]; await page.load(); assert.equal(page._sourceExpanded[key], undefined);
  page.toggleSourceConfiguration(tap({ key: 'venue.purposes:same' })); page.onHide(); assert.equal(Object.keys(page._sourceExpanded).length, 0);
  assert.equal(page.scrolls.length, 0); assert.ok(calls.every(name => name === 'getOrganizationConfigurationBatchWorkspace'));
});

test('来源详情与选择区域为兄弟节点，按钮独立隔离事件和按压反馈', () => {
  const template = fs.readFileSync(path.resolve(__dirname, '../../miniprogram/subpackages/org/pages/organizationCopy/organizationCopy.wxml'), 'utf8');
  const start = template.indexOf('<view class="copy-selection-grid copy-source-grid">'), end = template.indexOf('<block wx:else>', start), sourceArea = template.slice(start, end);
  assert.ok(start >= 0); assert.ok(sourceArea.includes('selection-option-card copy-source-choice'));
  assert.ok(sourceArea.includes('catchtap="toggleSourceConfiguration"')); assert.ok(sourceArea.includes('aria-label="{{item.sourceActionLabel}}"')); assert.ok(sourceArea.includes('aria-expanded="{{item.expanded}}"'));
  assert.ok(sourceArea.includes('class="copy-source-detail"><configuration-detail sections="{{item.preview.sections}}"'));
  assert.ok(sourceArea.includes('{{item.expanded ? batchText.collapse : text.open}}'));
  assert.equal(sourceArea.split('class="link ui-motion-chip ui-action-quiet ui-action-compact"').length - 1, 2);
  const css = fs.readFileSync(path.resolve(__dirname, '../../miniprogram/subpackages/org/pages/organizationCopy/organizationCopy.wxss'), 'utf8');
  assert.ok(css.includes('.copy-page .copy-source-item.copy-source-item-selected'));
  assert.ok(css.includes('border: 0; background: transparent; box-shadow: none;'));
  assert.ok(css.includes('flex: none; gap: var(--ui-label-gap)'));
  assert.ok(css.includes('width: auto; min-width: 0;'));
  const shell = sourceArea.slice(sourceArea.indexOf('wx:for="{{group.items}}"'), sourceArea.indexOf('<view class="selection-option-card copy-source-choice'));
  assert.ok(shell.includes('copy-source-item-selected')); assert.ok(!shell.includes('selection-option-card')); assert.ok(!shell.includes('catchtap')); assert.ok(!shell.includes('hover-class')); assert.ok(!shell.includes('ui-motion-card'));
  assert.ok(sourceArea.indexOf('</view></view>') < sourceArea.indexOf('class="inline-actions list-actions-below card-actions copy-source-actions"'));
  assert.ok(sourceArea.indexOf('class="copy-source-detail"') < sourceArea.indexOf('class="inline-actions list-actions-below card-actions copy-source-actions"'));
  assert.ok(sourceArea.includes('hover-stop-propagation="{{true}}"'));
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

test('组织间复制按本条规则的部门过滤同名组，切换、取消、清空、重开及提交都按编号处理', async () => {
  const { item, candidates } = copyScopeFixture();
  const batch = { ...incoming(), items: [item] };
  const writes = [];
  const page = harness(async ({ name, data }) => {
    if (name === 'getOrganizationConfigurationBatchWorkspace') return { status: 'success', items: [batch] };
    if (name === 'prepareOrganizationConfigurationBatch') return prepared(batch, () => candidates);
    if (name === 'copyOrganizationConfigurationBatch') { writes.push(clone(data.items)); return { status: 'success' }; }
    throw new Error(name);
  }, ['venue.bookingRules.receive']);
  page.setData({ tab: 'incoming' });
  await page.load();
  await page.receive(event(0));
  const open = index => page.openDictionary(tap({ itemIndex: 0, index }));
  const choose = id => page.confirmDictionary({ detail: { ids: id ? [id] : [] } });
  const ids = () => Array.from(page.data.pickerOptions, option => option.id);
  page.chooseReference({ ...tap({ itemIndex: 0, index: 0 }), detail: { value: 0 } });
  open(2);
  assert.deepEqual(ids(), ['g-a', 'g-b']);
  assert.deepEqual(Array.from(page.data.picker.filters[0].options, row => row.name), ['Department A', 'Department B']);
  choose('g-b');
  open(1); choose('a');
  assert.equal(page.data.complete, false);
  open(2);
  assert.deepEqual(ids(), ['g-a']);
  assert.equal(page.data.picker.filters[0].defaultId, 'a');
  choose('g-b');
  assert.equal(page.data.complete, false);
  choose('g-a');
  assert.equal(page.data.detailItems[0].references[2].selectedLabel, 'Staff');
  assert.equal(page.data.detailItems[0].references[2].selectedDepartment, 'Department A');
  assert.equal(page.data.complete, true);
  open(1); page.closePicker();
  open(2);
  assert.deepEqual(Array.from(page.data.pickerValue), ['g-a']);
  choose('');
  assert.equal(page.data.complete, false);
  open(1); choose('');
  open(2); assert.deepEqual(ids(), ['g-a', 'g-b']);
  assert.equal(page.data.picker.filters[0].defaultId, undefined);
  assert.equal(page.data.detailItems[0].references[2].selectedDepartment, '');
  page.closePicker();
  open(1); choose('b'); open(2); choose('g-b');
  await page.openDraft(batch, true);
  open(2);
  assert.deepEqual(ids(), ['g-b']);
  assert.deepEqual(Array.from(page.data.pickerValue), ['g-b']);
  page.closePicker();
  await page.applyDraft();
  assert.deepEqual(writes, [[{ itemId: item.id, references: { venue: 'target', department: 'b', group: 'g-b' } }]]);
});

test('审批、通讯录、日程按各自条件筛选，批内职能组跟随本批的目标部门', () => {
  const { copyReferenceOptions, copyDepartmentOptions } = require('../../miniprogram/subpackages/org/utils/organizationCopyPresentation');
  const rows = copyScopeFixture().candidates.choices.workGroup.concat({ id: 'batch:job', batchItemId: 'job', name: 'New' });
  const live = { id: 'a', name: 'Department A' };
  const list = payload => copyReferenceOptions(payload, { kind: 'workGroup', token: 'g' },
    { first: 'a', second: 'b' }, rows, () => live, 'Batch').map(row => row.id);
  const first = { departmentScope: 'specific', specificDepartmentId: 'first', workGroupScope: 'specific', specificWorkGroupId: 'g' };
  const second = { ...first, specificDepartmentId: 'second', specificWorkGroupId: 'other' };
  const filter = ids => copyDepartmentOptions([], { starterConditions: [{ ...first, specificDepartmentId: ids }] },
    { kind: 'workGroup', token: 'g' }, { first: 'a', second: 'b' }, copyScopeFixture().candidates.choices.department, 'Department')[0];
  assert.equal(filter('first').defaultId, 'a');
  assert.deepEqual(filter('first,second').options.map(row => row.id), ['a', 'b']);
  assert.equal(filter('first,second').defaultId, undefined);
  assert.deepEqual(list({ starterConditions: [first], steps: [{ conditions: [second] }] }), ['g-a', 'batch:job']);
  assert.deepEqual(list({ steps: [{ rules: [first, second] }] }), ['g-a', 'batch:job']);
  const rule = { audience: [{ departmentIds: ['first'], workGroupIds: ['g'] }],
    targets: [{ departmentIds: ['second'], workGroupIds: ['other'] }] };
  assert.deepEqual(list({ rule }), ['g-a', 'batch:job']);
  live.id = 'b';
  assert.deepEqual(list({ rule }), ['g-a']);
  assert.deepEqual(list({ steps: [{ rules: [{ ...first, specificDepartmentId: 'first,second' }] }] }), ['g-a', 'g-b', 'batch:job']);
  assert.deepEqual(list({ steps: [{ conditions: [first, { ...second, specificWorkGroupId: 'g' }] }] }), []);
});

test('旧服务端只有拼接名称时保留原有职能组与编号，重开不按同名文本猜归属', async () => {
  const { item, candidates } = copyScopeFixture();
  candidates.choices.workGroup = candidates.choices.workGroup.map(({ id, name }) => ({ id, name }));
  const batch = { ...incoming(), items: [item] };
  const page = harness(async () => prepared(batch, () => candidates));
  await page.openDraft(batch);
  const open = index => page.openDictionary(tap({ itemIndex: 0, index }));
  const choose = id => page.confirmDictionary({ detail: { ids: [id] } });
  page.chooseReference({ ...tap({ itemIndex: 0, index: 0 }), detail: { value: 0 } });
  open(2); choose('g-b');
  open(1); choose('b');
  await page.openDraft(batch, true);
  open(2);
  assert.deepEqual(Array.from(page.data.pickerOptions, option => option.name), ['Staff · Department A', 'Staff · Department B']);
  assert.deepEqual(Array.from(page.data.pickerValue), ['g-b']);
  assert.equal(page.data.complete, true);
  assert.equal(page.applicationItems()[0].references.group, 'g-b');
});

test('组织复制仅挂载当前字典或人员选择器，确认和取消后切换不串值', async () => {
  const file = path.resolve(__dirname, '../../miniprogram/subpackages/org/pages/organizationCopy/organizationCopy.wxml');
  const template = fs.readFileSync(file, 'utf8');
  const audit = fs.readFileSync(path.resolve(__dirname, '../../scripts/ui-audit.js'), 'utf8');
  const scanner = {};
  vm.runInNewContext(audit.slice(audit.indexOf('function tokenizeWxml('), audit.indexOf('function scanWxml(')), scanner);
  const tags = scanner.tokenizeWxml(template).map(token => token.raw);
  const index = tags.findIndex(tag => tag.startsWith('<scoring-object-picker ') && tag.includes('bindconfirm="confirmDictionary"'));
  assert.ok(index >= 0);
  assert.ok(tags[index].includes('wx:if="{{picker && picker.dictionary}}"'));
  assert.ok(tags[index].includes('visible="{{!!picker}}"') && tags[index].includes('bindcancel="closePicker"'));
  assert.ok(tags[index + 1].startsWith('<personnel-picker ') && tags[index + 1].includes('wx:elif="{{picker}}"'));
  assert.ok(tags[index + 1].includes('visible="{{!!picker}}"') && tags[index + 1].includes('bind:cancel="closePicker"')
    && tags[index + 1].includes('bind:confirm="confirmPicker"'));
  assert.ok(tags.some(tag => tag.startsWith('<scoring-object-picker ') && tag.includes('visible="{{organizationPicker}}"')
    && tag.includes('bindconfirm="confirmOrganizations"') && !tag.includes('wx:elif=')));
  const { item, candidates } = copyScopeFixture();
  candidates.references.push({ token: 'member', kind: 'person', label: 'Member' });
  candidates.people = [{ id: 'person-a', personId: 'person-a', name: 'Member' }];
  const batch = { ...incoming(), items: [item] };
  const page = harness(async () => prepared(batch, () => candidates));
  await page.openDraft(batch);
  const department = () => page.openDictionary(tap({ itemIndex: 0, index: 1 }));
  const member = () => page.openPicker(tap({ itemIndex: 0, index: 3 }));
  const closed = () => {
    assert.equal(page.data.picker, null);
    assert.equal(page.data.pickerOptions.length + page.data.pickerValue.length, 0);
  };
  department();
  assert.equal(page.data.picker.dictionary, true);
  page.confirmDictionary({ detail: { ids: ['a'] } });
  closed();
  member();
  assert.equal(page.data.picker.level, 'person');
  assert.equal(page.data.pickerValue.length, 0);
  page.confirmPicker({ detail: { keys: ['person-a'] } });
  closed();
  department();
  assert.deepEqual(Array.from(page.data.pickerValue), ['a']);
  page.closePicker();
  closed();
  member();
  assert.deepEqual(Array.from(page.data.pickerValue, row => row.id), ['person-a']);
  page.closePicker();
  closed();
  assert.equal(page.applicationItems()[0].references.department, 'a');
  assert.equal(page.applicationItems()[0].references.member, 'person-a');
});

test('接收映射保留岗位编号、重名组和历史原文，切换对象时迟到的岗位确认不清空部门', async () => {
  const { item, candidates } = copyScopeFixture();
  item.payload.ruleType = 'person';
  item.payload.assignmentReference = 'assignment';
  candidates.references.push({ token: 'assignment', kind: 'assignments', label: 'Source · Historical' });
  const full = 'Department A · Staff';
  candidates.choices.workGroup.push({ id: 'full', departmentId: 'a', departmentName: 'Department A', workGroupName: full, name: full });
  const assignment = { id: 'job', assignmentId: 'job', name: 'A', departmentName: 'Department A', departmentId: 'a',
    workGroupName: full, identityCategoryName: 'Manager', assignmentLabel: 'Manager · Department A · ' + full };
  candidates.assignments = [assignment, { ...assignment, id: 'plain', assignmentId: 'plain', workGroupName: 'Staff',
    assignmentLabel: 'Manager · Department A · Staff' }, { id: 'old', assignmentId: 'old', name: 'B', assignmentLabel: 'Other · Original' }];
  const batch = { ...incoming(), items: [item] };
  const writes = [];
  const page = harness(async ({ name, data }) => {
    if (name === 'prepareOrganizationConfigurationBatch') return prepared(batch, () => candidates);
    if (name === 'copyOrganizationConfigurationBatch') { writes.push(clone(data.items)); return { status: 'success' }; }
    if (name === 'getOrganizationConfigurationBatchWorkspace') return { status: 'success', items: [batch] };
    throw new Error(name);
  }, ['venue.bookingRules.receive']);
  const open = index => page.openDictionary(tap({ itemIndex: 0, index }));
  const pick = id => page.confirmDictionary({ detail: { ids: [id] } });
  const openJob = () => page.openPicker(tap({ itemIndex: 0, index: 3 }));
  const job = (...keys) => page.confirmPicker({ detail: { keys } });
  const target = index => page.data.detailItems[0].references[index];
  const caption = require('../../shared/locales/zh-CN/personnelPicker').groupWithDepartment('Staff', '');
  await page.openDraft(batch);
  page.chooseReference({ ...tap({ itemIndex: 0, index: 0 }), detail: { value: 0 } });
  open(1); pick('a'); open(2); pick('full');
  assert.equal(target(2).selectedLabel, caption);
  openJob(); job('job');
  assert.equal(target(3).selectedLabel, 'A');
  assert.deepEqual(Array.from(target(3).selectedTags, tag => tag.text), ['Department A', caption, 'Manager']);
  await page.openDraft(batch, true);
  assert.equal(target(3).selectedTags[1].text, caption);
  openJob(); job('removed');
  assert.equal(page.applicationItems()[0].references.assignment, 'job');
  page.closePicker();
  open(1); job();
  assert.equal(page.applicationItems()[0].references.department, 'a');
  assert.equal(page.data.picker.dictionary, true);
  pick('b');
  assert.equal(page.data.complete, false);
  assert.equal(target(2).selectedDepartment, '');
  open(2); pick('g-b');
  openJob(); job('old');
  assert.equal(target(3).selectedLabel, 'B · Other · Original');
  assert.equal(target(3).selectedTags.length, 0);
  openJob(); job();
  assert.equal(page.data.complete, false);
  openJob(); job('plain');
  assert.equal(target(3).selectedTags[1].text, 'Staff');
  assert.equal(page.data.complete, true);
  await page.applyDraft();
  assert.deepEqual(writes, [[{ itemId: item.id, references: { venue: 'target', department: 'b', group: 'g-b', assignment: 'plain' } }]]);
});

test('同名人员映射逐岗回显职能组，重读与清空均保留自然人编号含义', async () => {
  const role = (id, departmentName, workGroupName, assignmentNatureName) => ({
    id, assignmentId:id, name:'Member', identityCategoryName:'Manager', departmentName, assignmentNatureName,
    departmentId:departmentName, workGroupId:'g-'+id, workGroupName,
    assignmentLabel:['Manager', departmentName, workGroupName].join(' · ')
  });
  const people = [
    { id:'p1', personId:'p1', name:'Member', assignments:[role('j1','A','A · Staff','Regular'),role('j2','B','Staff','Part time')] },
    { id:'p2', personId:'p2', name:'Member', assignments:[role('j3','A','Staff')] }
  ];
  const batch = { ...incoming(), items:[{ id:'rule', kind:'hr.directoryRules', name:'Rule',
    payload:{ audience:[{ type:'people', personIds:['source'] }], targets:[{ type:'self' }] } }] };
  const page = harness(async () => prepared(batch, () => ({
    references:[{ token:'source', kind:'person', label:'Source' }], people, choices:{}
  })), ['hr.directoryRules.receive']);
  const open = () => page.openPicker(tap({itemIndex:0,index:0}));
  const pick = (...keys) => page.confirmPicker({detail:{keys}});
  const selected = () => page.data.detailItems[0].references[0];
  const roles = () => Array.from(selected().selectedRoles || [], row => [row.key, ...row.tags.map(tag => tag.text)]);
  const caption = require('../../shared/locales/zh-CN/personnelPicker').groupWithDepartment('Staff','');
  await page.openDraft(batch);
  open();
  assert.equal(page.data.picker.level, 'person');
  pick('p1');
  assert.equal(selected().selectedLabel,'Member');
  assert.equal(page.applicationItems()[0].references.source,'p1');
  assert.deepEqual(roles(), [['j1','Regular','A',caption,'Manager'],['j2','Part time','B','Staff','Manager']]);
  people.reverse();
  await page.openDraft(batch,true);
  assert.deepEqual(roles(), [['j1','Regular','A',caption,'Manager'],['j2','Part time','B','Staff','Manager']]);
  open();
  assert.equal(page.data.pickerValue[0].personId, 'p1');
  pick('j2');
  assert.equal(page.applicationItems()[0].references.source,'p1');
  pick('p2');
  assert.deepEqual(roles(), [['j3','A','Staff','Manager']]);
  assert.equal(page.applicationItems()[0].references.source,'p2');
  open(); pick();
  assert.deepEqual(roles(),[]);
  assert.equal(page.applicationItems()[0].references.source,'');
  assert.equal(page.data.complete,false);
});
