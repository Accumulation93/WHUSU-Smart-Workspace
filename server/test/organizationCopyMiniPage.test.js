'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const fs = require('node:fs');
const path = require('node:path');
const { createRequire } = require('node:module');

function harness(api) {
  const file = path.resolve(__dirname, '../../miniprogram/subpackages/org/pages/organizationCopy/organizationCopy.js');
  const localRequire = createRequire(file);
  let definition, epoch = 0;
  const versions = new Map();
  vm.runInNewContext(fs.readFileSync(file, 'utf8'), {
    Page(value) { definition = value; }, wx: { pageScrollTo() {} },
    require(name) {
      if (name.endsWith('/utils/authorizationAccess')) return { readCurrentAuthorizationAccess: async () => ({ mode: 'enforced',
        grantedCapabilities: ['venue.purposes.share', 'venue.purposes.receive', 'venue.activityRules.share', 'venue.activityRules.receive'] }) };
      if (name.endsWith('/utils/api')) return { callFunction: api, getErrorText: error => error.message, showShortToast() {} };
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
  const page = Object.assign({}, definition, { data: JSON.parse(JSON.stringify(definition.data)), setData(values) {
    for (const [key, value] of Object.entries(values)) {
      const parts = key.replace(/\[(\d+)\]/g, '.$1').split('.'); let target = this.data;
      for (const part of parts.slice(0, -1)) target = target[part];
      target[parts.at(-1)] = value;
    }
  } });
  page.onLoad(); page._active = true;
  return page;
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
  page.selectOrganizations(tap({})); assert.equal(page.data.targetCount, 2);
  page.share(); assert.ok(page.data.confirmation.includes('Target A')); assert.ok(page.data.confirmation.includes('Office'));
  assert.equal(calls.filter(call => call.name === 'shareOrganizationConfigurationBatch').length, 0);
  await page.confirm();
  const writes = calls.filter(call => call.name === 'shareOrganizationConfigurationBatch');
  assert.equal(writes.length, 1); assert.equal(writes[0].data.items.length, 2); assert.deepEqual(writes[0].data.targetOrganizationIds, ['org-a', 'org-b']);
  assert.equal(page.data.tab, 'outgoing'); assert.equal(page.data.sharing, false);
});

test('单项快捷分享不覆盖多选草稿，取消后选择仍然保留', async () => {
  const page = harness(async () => ({ status: 'success', items: [source('one', 'venue.purposes', 'Meeting'), source('two', 'hr.departments', 'Office')], organizations: [] }));
  await page.load(); page.selectVisible(tap({}));
  page.startShare(tap({ key: 'venue.purposes:one' })); assert.equal(page.data.shareItems.length, 1);
  page.cancelShare(); assert.equal(page.data.selectedCount, 2); assert.equal(page.data.sharing, false);
});

test('接收搜索命中单项仍保留全批，展开不按配置类型拆分', async () => {
  const page = harness(async () => ({ status: 'success', items: [incoming()] }));
  page.setData({ tab: 'incoming' }); await page.load(); page.search({ detail: { value: 'Office' } });
  assert.equal(page.data.items.length, 1); assert.equal(page.data.items[0].items.length, 2);
  page.toggleBatch(tap({ id: 'batch-a', legacy: false })); assert.equal(page.data.items[0].expanded, true);
  assert.equal(page.data.items[0].items[0].name, 'Meeting');
});

test('接收重试复用请求号，全批预览与确认后一次复制并回读全部状态', async () => {
  const calls = []; let failReceive = true, state = 'draft';
  const page = harness(async ({ name, data }) => {
    calls.push({ name, data: clone(data) });
    if (name === 'getOrganizationConfigurationBatchWorkspace') return { status: 'success', items: [incoming()] };
    if (name === 'receiveOrganizationConfigurationBatch') { if (failReceive) { failReceive = false; throw new Error('network'); } return { status: 'success', id: 'batch-a' }; }
    if (name === 'getOrganizationConfigurationBatch') return { ...incoming(), status: 'success', state, shareAvailable: true };
    if (name === 'getOrganizationConfigurationBatchCandidates') return { status: 'success', references: data.itemId === 'one' ? [{ token: 'venueId', kind: 'venue', label: 'Source venue' }] : [], choices: { venue: [{ id: 'target', name: 'Target venue' }] } };
    if (name === 'previewOrganizationConfigurationBatch') return { status: 'success', previewToken: 'preview-a', canApply: true, identityPreviews: [] };
    if (name === 'applyOrganizationConfigurationBatch') { state = 'applied'; return { status: 'success', id: 'batch-a' }; }
    throw new Error(name);
  });
  page.setData({ tab: 'incoming' }); await page.load(); page.receive(event(0)); await tick();
  assert.equal(page.data.busy, false); assert.equal(page.data.notice, 'network');
  page.receive(event(0)); await tick();
  const receives = calls.filter(call => call.name === 'receiveOrganizationConfigurationBatch'); assert.equal(receives[0].data.requestId, receives[1].data.requestId);
  assert.equal(page.data.complete, false);
  page.chooseReference({ ...tap({ itemIndex: 0, index: 0 }), detail: { value: 0 } });
  assert.equal(page.data.complete, true); await page.applyDraft(); assert.equal(page.data.previewReady, true);
  await page.applyDraft(); assert.ok(page.data.confirmation.includes('Source venue → Target venue'));
  assert.equal(calls.filter(call => call.name === 'applyOrganizationConfigurationBatch').length, 0);
  page.cancelConfirmation(); await page.applyDraft(); await page.confirm();
  const applied = calls.find(call => call.name === 'applyOrganizationConfigurationBatch');
  assert.deepEqual(applied.data.items, [{ itemId: 'one', references: { venueId: 'target' } }, { itemId: 'two', references: {} }]);
  assert.equal(applied.data.previewToken, 'preview-a'); assert.equal(page.data.batchDraft.state, 'applied'); assert.equal(page.data.busy, false);
});

test('隐藏页面使旧写入回调失效，不能恢复资料或解除新操作锁', async () => {
  let release; const waiting = new Promise(resolve => { release = resolve; }); const page = harness(async () => waiting);
  page.prepare('share', 'shareOrganizationConfigurationBatch', { items: [] }, 'Confirm'); const pending = page.confirm();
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
  await page.load(); page.selectVisible(tap({})); page.startShare(tap({})); page.selectOrganizations(tap({})); page.share();
  const request = page._shareRequest;
  await page.confirm(); assert.equal(page.data.confirmation, null); assert.equal(page.locked(), false);
  await page.retry();
  assert.equal(page.data.tab, 'outgoing'); assert.equal(page.data.sharing, false); assert.equal(page.data.items.length, 1);
  assert.equal(page._shareRequest, request); assert.equal(page._selected['venue.purposes:one'], true); assert.equal(page._targets['org-a'], true);
  assert.equal(calls.filter(call => call.name === 'shareOrganizationConfigurationBatch').length, 1);
});

test('接收结果未知时刷新已接收列表，不重发整批接收', async () => {
  const calls = [];
  const page = harness(async ({ name, data }) => {
    calls.push({ name, data: clone(data) });
    if (name === 'receiveOrganizationConfigurationBatch') throw new Error('network');
    return { status: 'success', items: [{ ...incoming(), state: data.tab === 'drafts' ? 'draft' : 'available' }] };
  });
  page.setData({ tab: 'incoming' }); await page.load(); page.receive(event(0)); await tick(); await page.retry();
  assert.equal(page.data.tab, 'drafts'); assert.equal(page.data.items[0].state, 'draft');
  assert.equal(calls.filter(call => call.name === 'receiveOrganizationConfigurationBatch').length, 1);
});

test('旧身份性质候选区分同批来源，撤销详情不能提示已经独立复制', async () => {
  const batch = { ...incoming(), state: 'draft', shareAvailable: true, items: [{ id: 'identity', kind: 'hr.identities', payload: { name: 'Member', natureReferences: [] } }] };
  const page = harness(async ({ name }) => name === 'getOrganizationConfigurationBatch' ? { ...batch, status: 'success' } : {
    status: 'success', choices: { nature: [{ id: 'local', name: 'Nature' }, { id: 'batch:nature', name: 'Nature' }] }
  });
  await page.openDraft({ id: batch.id });
  const options = page.data.detailItems[0].legacyNatureOptions;
  assert.equal(options[0].name, 'Nature'); assert.equal(options[1].name, page.data.batchText.batchReference + ' · Nature');
  batch.state = 'revoked'; batch.shareAvailable = false; await page.openDraft({ id: batch.id });
  assert.equal(page.data.batchDraft.state, 'revoked'); assert.equal(page.data.detailItems[0].legacyNatureOptions.length, 0);
  const template = fs.readFileSync(path.resolve(__dirname, '../../miniprogram/subpackages/org/pages/organizationCopy/organizationCopy.wxml'), 'utf8');
  assert.ok(template.includes('wx:if="{{!batchDraft.shareAvailable && batchDraft.state !== \'applied\'}}"'));
});

test('人员与岗位沿用共享选择器，确认清空立即使整批不可提交', async () => {
  const page = harness(async ({ name }) => name === 'getOrganizationConfigurationBatch' ? { ...incoming(), status: 'success', state: 'draft', shareAvailable: true } : {
    status: 'success', references: [{ token: 'person', kind: 'person', label: 'Member' }], people: [{ id: 'person-a', personId: 'person-a', name: 'Member' }], choices: {} });
  await page.openDraft({ id: 'batch-a' });
  page.openPicker(tap({ itemIndex: 0, index: 0 })); assert.equal(page.data.picker.level, 'person'); page.confirmPicker({ detail: { keys: ['person-a'] } });
  page.openPicker(tap({ itemIndex: 1, index: 0 })); page.confirmPicker({ detail: { keys: ['person-a'] } }); assert.equal(page.data.complete, true);
  page.openPicker(tap({ itemIndex: 0, index: 0 })); assert.equal(page.data.pickerValue.length, 1); page.confirmPicker({ detail: { keys: [] } }); assert.equal(page.data.complete, false);
  const template = fs.readFileSync(path.resolve(__dirname, '../../miniprogram/subpackages/org/pages/organizationCopy/organizationCopy.wxml'), 'utf8');
  assert.ok(template.includes('selection-level="{{picker.level}}"'));
});

test('整批复制后启用单项须确认目标，取消不写入并回读启用状态', async () => {
  const writes = []; let enabled = false;
  const page = harness(async ({ name, data }) => {
    if (name === 'getOrganizationConfigurationBatch') return { ...incoming(), status: 'success', state: 'applied', items: [{ id: 'rule-a', kind: 'venue.openRules', payload: { name: 'Source' }, activation: { enabled, revision: 'a'.repeat(64), shared: true, venueName: 'Target venue', payload: { name: 'Current copy', cycleType: 'daily', cycleValues: [], timeStart: '08:00', timeEnd: '22:00' } } }] };
    if (name === 'enableOrganizationConfigurationBatchItem') { writes.push(clone(data)); enabled = true; return { status: 'success', id: 'batch-a' }; } throw new Error(name);
  });
  await page.openDraft({ id: 'batch-a' }); page.enableCopy(tap({ itemIndex: 0 })); assert.match(page.data.confirmation, /Target venue/); assert.match(page.data.confirmation, /Current copy/);
  page.cancelConfirmation(); assert.equal(writes.length, 0); page.enableCopy(tap({ itemIndex: 0 })); await page.confirm();
  assert.deepEqual(writes, [{ id: 'batch-a', itemId: 'rule-a', legacy: false, revision: 'a'.repeat(64) }]); assert.equal(page.data.detailItems[0].activation.enabled, true);
  page.enableCopy(tap({ itemIndex: 0 })); assert.equal(page.data.confirmation, null);
});

test('批次缺少任一候选加载结果时不能把部分内容当作准备完成', async () => {
  const page = harness(async ({ name, data }) => {
    if (name === 'getOrganizationConfigurationBatch') return { ...incoming(), status: 'success', state: 'draft', shareAvailable: true };
    if (data.itemId === 'two') throw new Error('candidates unavailable'); return { status: 'success', references: [], choices: {} };
  });
  await page.openDraft({ id: 'batch-a' }); assert.equal(page.data.detailReady, false); assert.equal(page.data.complete, false); assert.match(page.data.notice, /candidates unavailable/);
  await page.applyDraft(); assert.equal(page.data.confirmation, null);
});
test('预览失败后刷新保留仍有效映射，失效候选清空并阻止整批提交', async () => {
  let candidateValid = true;
  const page = harness(async ({ name }) => {
    if (name === 'getOrganizationConfigurationBatch') return { ...incoming(), status: 'success', state: 'draft', shareAvailable: true };
    if (name === 'getOrganizationConfigurationBatchCandidates') return { status: 'success', references: [{ token: 'departmentId', kind: 'department', label: 'Source' }], choices: { department: candidateValid ? [{ id: 'dep-a', name: 'Target' }] : [] } };
    if (name === 'previewOrganizationConfigurationBatch') throw new Error('preview rejected');
    throw new Error(name);
  });
  await page.openDraft({ id: 'batch-a' });
  page.chooseReference({ ...tap({ itemIndex: 0, index: 0 }), detail: { value: 0 } });
  page.chooseReference({ ...tap({ itemIndex: 1, index: 0 }), detail: { value: 0 } });
  await page.applyDraft(); assert.match(page.data.notice, /preview rejected/);
  await page.retry(); assert.equal(page.data.complete, true); assert.equal(page.applicationItems()[1].references.departmentId, 'dep-a');
  assert.equal(page.data.previewReady, false);
  candidateValid = false; await page.retry(); assert.equal(page.data.complete, false); assert.equal(page.applicationItems()[0].references.departmentId, undefined);
});

test('分享记录区分有效分享与接收组织状态，字典副本不提示启用', async () => {
  const sent = { ...incoming(), targetOrganizations: [{ id: 'org-a', name: 'Target', state: 'applied' }] };
  const page = harness(async ({ name }) => name === 'getOrganizationConfigurationBatchWorkspace' ? { status: 'success', items: [sent] } : { ...sent, status: 'success', state: 'applied' });
  page.setData({ tab: 'outgoing' }); await page.load(); assert.equal(page.data.items[0].stateText, '分享中');
  page.changeStatus({ detail: { value: 1 } }); assert.equal(page.data.items.length, 0);
  page.changeStatus({ detail: { value: 3 } }); assert.equal(page.data.items.length, 1);
  await page.openDraft({ id: 'batch-a' }); assert.equal(page.data.needsActivation, false);
});

test('超额全选保持完整选择，提前说明上限且不发送任何分享写入', async () => {
  let writes = 0;
  const page = harness(async ({ name }) => {
    if (name !== 'getOrganizationConfigurationBatchWorkspace') { writes++; throw new Error('unexpected write'); }
    return { status: 'success', items: [source('one', 'venue.purposes', 'One'), source('two', 'venue.purposes', 'Two')], maxItems: 1, maxTargets: 1, organizations: [{ id: 'a', name: 'A' }, { id: 'b', name: 'B' }] };
  });
  await page.load(); page.selectVisible(tap({})); page.startShare(tap({})); assert.equal(page.data.selectedCount, 2); assert.equal(page.data.sharing, false); assert.match(page.data.notice, /1 项/);
  page.startShare(tap({ key: 'venue.purposes:one' })); page.selectOrganizations(tap({})); page.share(); assert.equal(page.data.targetCount, 2); assert.equal(page.data.confirmation, null); assert.match(page.data.notice, /1 个/); assert.equal(writes, 0);
});
