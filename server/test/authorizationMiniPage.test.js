'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const fs = require('node:fs');
const path = require('node:path');
const { createRequire } = require('node:module');
const editor = require('../../shared/authorizationEditor');
const copy = require('../../shared/locales/zh-CN/authorization');

function pageHarness(api, options = {}, pageName = 'authorizationEditor', access = { mode: 'shadow', grantedCapabilities: [] }, session) {
  const file = path.join(__dirname, '../../miniprogram/subpackages/org/pages', pageName, pageName + '.js');
  const localRequire = createRequire(file);
  let definition, generation = 0;
  const navigation = [];
  const context = { Page(value) { definition = value; }, wx: { navigateBack() {}, pageScrollTo() {} },
    require(request) {
      if (request.endsWith('/utils/dialogKeyboard')) {
        return require('./helpers/dialogKeyboardFixture')(localRequire.resolve(request));
      }
      if (request.endsWith('/utils/authorizationAccess')) return { readCurrentAuthorizationAccess: async () => access };
      if (request.endsWith('/utils/api')) return { callFunction: api, getErrorText: error => error.message, createLocalError: message => new Error(message),
        createResultError: (result, fallback) => Object.assign(new Error(fallback), { code: result.code || result.status }), showShortToast() {} };
      if (request.endsWith('/utils/orgSession')) return session || { consume() {}, getSnapshot() { return { role: 'admin' }; }, beginRequest() { return generation; }, invalidateRequests() { generation++; }, isRequestCurrent(_page, request) { return request === generation; }, isCurrent() { return true; } };
      if (request.endsWith('/utils/navigationBarMetrics')) return { getNavigationBarMetrics: () => ({ totalHeight: 88 }) };
      if (request.endsWith('/utils/trustedNavigation')) return { navigateToTrustedRoute: url => navigation.push(url) };
      if (request.endsWith('/utils/dateTime')) return { formatListTime: value => value, formatDetailTime: value => value, splitSystemDateTime: value => ({ date: value.slice(0, 10), time: value.slice(11, 16) }), systemDateTimeToIsoUtc: (date, time) => date + 'T' + time + ':00.000Z' };
      return localRequire(request);
    } };
  vm.runInNewContext(fs.readFileSync(file, 'utf8'), context, { filename: file });
  const page = Object.assign({}, ...(definition.behaviors || []).map(behavior => behavior.methods), definition, { navigation, data: JSON.parse(JSON.stringify(definition.data)),
    setData(patch) {
      for (const [key, value] of Object.entries(patch)) {
        const parts = key.replace(/\[(\d+)\]/g, '.$1').split('.'); let target = this.data;
        for (const part of parts.slice(0, -1)) target = target[part];
        target[parts[parts.length - 1]] = value;
      }
    } });
  page.onLoad(options); page._active = true;
  return page;
}

function fixture() {
  const state = { status: 'success', mode: 'shadow', revision: 1, isSuper: true, canInspectOthers: true, canManageDelegations: true, rules: [], schemes: [], delegations: [], catalog: [
    { key: 'venue.bookings.read', resourceType: 'venue.bookings', action: 'read', scopes: ['self', 'organization', 'assignmentScope'], fields: [] }
  ] };
  const directory = { status: 'success', assignments: [{ assignmentId: 'job-a', name: '成员甲', departmentId: 'department-a', departmentName: '部门甲' }], adminGrants: [{ adminGrantId: 'grant-a', name: '管理员甲' }] };
  const calls = [];
  const api = async ({ name, data }) => {
    calls.push({ name, data: JSON.parse(JSON.stringify(data)) });
    if (name === 'getAuthorizationManagement') return state;
    if (name === 'getAuthorizationCandidates') return directory;
    if (name === 'previewAuthorizationRule') return { status: 'success', ...(data.assignmentMode === 'snapshot' ? { previewToken: 'fixture-preview-token' } : {}), rule: data, impact: { peopleCount: 1, roleCount: 1, roles: [{ name: '成员甲', role: 'user', subjectId: 'job-a', before: null, after: data.policy }] } };
    if (name === 'saveAuthorizationRule') {
      state.rules = [{ ...data, id: 'rule-a', version: 1 }]; state.revision++;
      return { status: 'success', rule: state.rules[0] };
    }
    if (name === 'previewAuthorizationDelegation') return { status: 'success', delegation: data, impact: { peopleCount: 1, roleCount: 1, roles: [{ name: '管理员甲', role: 'admin', subjectId: 'grant-a', before: null, after: data.envelope }] } };
    if (name === 'saveAuthorizationDelegation') {
      state.delegations = [{ ...data, id: 'delegation-a', version: 1 }]; state.revision++;
      return { status: 'success', delegation: state.delegations[0] };
    }
    throw new Error('unexpected_api:' + name);
  };
  return { state, directory, calls, api };
}

test('原生授权模板的条件分支不与循环同标签，避免官方编译失去前置条件', () => {
  for (const template of ['authorization/authorization', 'authorization/authorizationPermissionTree', 'authorization/authorizationLine',
    'authorizationEditor/authorizationEditor', 'authorizationChanges/authorizationChanges']) {
    const source = fs.readFileSync(path.join(__dirname, '../../miniprogram/subpackages/org/pages', template + '.wxml'), 'utf8');
    let cursor = 0;
    while (cursor < source.length) {
      const start = source.indexOf('<', cursor); if (start < 0) break;
      if (source.startsWith('<!--', start)) { cursor = source.indexOf('-->', start) + 3; continue; }
      let quote = '', attributes = '', end = start + 1;
      for (; end < source.length; end++) {
        const char = source[end];
        if (quote) { if (char === quote) quote = ''; }
        else if (char === '"' || char === "'") quote = char;
        else if (char === '>') break;
        else attributes += char;
      }
      assert.equal(/\bwx:(else|elif)\b/.test(attributes) && /\bwx:for\b/.test(attributes), false, template + ':' + source.slice(start, end + 1));
      cursor = end + 1;
      if (attributes.startsWith('wxs ')) { const close = source.indexOf('</wxs>', cursor); if (close >= 0) cursor = close + 6; }
    }
  }
});

test('授权身份三步配置保存回读，复杂授权不因切换视图丢失限制', async () => {
  const source = fixture();
  source.state.schemes = [{ id: 'identity-a', name: '场地查看员', publishedVersion: 1,
    capabilities: ['venue.bookings.read'], publishedCapabilities: ['venue.bookings.read'] }];
  const page = pageHarness(source.api); await page.load();
  assert.equal(page.data.advanced, false);
  page.openPersonnel({ currentTarget: { dataset: { kind: 'assignments' } } });
  page.confirmPersonnel({ detail: { keys: ['job-a'] } });
  await page.review();
  assert.equal(source.calls.filter(item => item.name === 'previewAuthorizationRule').length, 0);
  page.selectScheme({ detail: { value: 1 } });
  page.toggleScope({ currentTarget: { dataset: { kind: 'self' } } });
  await page.review(); await page.save();
  assert.equal(source.state.rules[0].name, require('../../shared/locales/zh-CN/authorization').identityGrantName('场地查看员'));
  assert.equal(source.state.rules[0].schemeId, 'identity-a');
  assert.deepEqual(source.state.rules[0].policy.scopes, [{ kind: 'self' }]);
  const reopened = pageHarness(source.api, { id: 'rule-a' }); await reopened.load();
  assert.equal(reopened.data.advanced, false);
  reopened.toggleAdvanced();
  reopened.chooseEffect({ currentTarget: { dataset: { effect: 'deny' } } });
  const before = JSON.stringify(reopened.data.draft);
  reopened.toggleAdvanced();
  assert.equal(reopened.data.advanced, true);
  assert.equal(JSON.stringify(reopened.data.draft), before);
  const home = pageHarness(source.api, {}, 'authorization'); await home.load();
  assert.equal(home.data.allocations[0].recipientRows[0].name, '成员甲');
  assert.equal(home.data.allocations[0].roleName, '场地查看员');
  home.onHide(); assert.equal(home.data.allocations.length, 0);
});

test('迁移生成的角色正常进入原生编辑、发布、分配和复制流程', async () => {
  const source = fixture();
  Object.assign(source.state, { mode: 'enforced', unifiedIdentity: true, roleBindingOnly: true });
  const role = { id: 'compat-rule-generated', name: '既有场地授权', version: 1, publishedVersion: 1, compatibilityOnly: true,
    canEdit: true, canPublish: true, capabilities: ['venue.bookings.read'], publishedCapabilities: ['venue.bookings.read'] };
  source.state.schemes = [role, { id: 'draft-only', name: '未发布草稿', publishedVersion: 0, capabilities: ['venue.bookings.read'] }];
  const calls = [];
  const api = async input => {
    const { name, data } = input;
    calls.push({ name, data });
    if (name === 'saveAuthorizationScheme') {
      Object.assign(role, { name: data.name, version: 2 });
      return { status: 'success', scheme: role };
    }
    if (name === 'previewAuthorizationScheme') return { status: 'success', rules: [], roles: [],
      peopleCount: 0, roleCount: 0, capabilities: role.capabilities };
    if (name === 'getAuthorizationSchemeVersions') return { status: 'success', versions: [] };
    if (name === 'publishAuthorizationScheme') {
      Object.assign(role, { version: 3, publishedVersion: 2 });
      return { status: 'success', publishedVersion: 2 };
    }
    if (name === 'getOrganizationConfigurationBatchWorkspace') return { status: 'success', items: data.tab === 'source' ? [{ id: role.id, sourceRecordId: role.id,
      kind: 'authorization.schemes', name: role.name, sourceRevision: 'a'.repeat(64), payload: { name: role.name, capabilities: role.publishedCapabilities } }] : [],
      organizations: [{ id: 'org-b', name: '目标组织' }] };
    if (name === 'shareOrganizationConfigurationBatch') return { status: 'success', id: 'batch-generated' };
    if (name === 'previewAuthorizationRule') return { ...await source.api(input), previewToken: 'generated-role-preview' };
    return source.api(input);
  };
  const access = { mode: 'enforced', grantedCapabilities: ['authorization.schemes.share'] };
  const home = pageHarness(api, { tab: 'schemes' }, 'authorization', access);
  await home.load();
  assert.equal(home.data.hasPublishedSchemes, true);
  assert.equal(home.data.schemes[0].versionText, copy.schemeVersion(1));
  assert.equal(home.data.canCopy, true);
  home.edit({ currentTarget: { dataset: { kind: 'scheme', id: role.id } } });
  home.changes({ currentTarget: { dataset: { kind: 'publish', id: role.id } } });
  home.openOrganizationCopy();
  assert.deepEqual(home.navigation, [
    '/subpackages/org/pages/authorizationEditor/authorizationEditor?kind=scheme&id=' + role.id,
    '/subpackages/org/pages/authorizationChanges/authorizationChanges?kind=publish&id=' + role.id,
    '/subpackages/org/pages/organizationCopy/organizationCopy'
  ]);

  const edit = pageHarness(api, { kind: 'scheme', id: role.id }); await edit.load();
  edit.setData({ 'draft.name': '迁移角色改名' });
  await edit.review();
  assert.equal(calls.find(call => call.name === 'saveAuthorizationScheme').data.id, role.id);
  const changes = pageHarness(api, { kind: 'publish', id: role.id }, 'authorizationChanges'); await changes.load();
  assert.equal(changes.data.ready, true);
  await changes.confirm();
  assert.equal(calls.find(call => call.name === 'publishAuthorizationScheme').data.version, 2);

  const allocate = pageHarness(api); await allocate.load();
  assert.deepEqual(Array.from(allocate.data.schemes, scheme => scheme.id), ['', role.id]);
  allocate.openPersonnel({ currentTarget: { dataset: { kind: 'assignments' } } });
  allocate.confirmPersonnel({ detail: { keys: ['job-a'] } });
  allocate.selectScheme({ detail: { value: 1 } });
  allocate.toggleScope({ currentTarget: { dataset: { kind: 'self' } } });
  await allocate.review(); await allocate.save();
  assert.equal(source.state.rules[0].schemeId, role.id);
  assert.equal(source.state.rules[0].bindingModel, 'role');

  const workspace = pageHarness(api, { kind: 'authorization.schemes' }, 'organizationCopy', access);
  await workspace.load();
  workspace.startShare({ currentTarget: { dataset: { key: 'authorization.schemes:' + role.id } } });
  workspace.openOrganizations();
  workspace.confirmOrganizations({ detail: { ids: ['org-b'] } });
  assert.equal(calls.filter(call => call.name === 'shareOrganizationConfigurationBatch').length, 0);
  await workspace.share();
  const shared = JSON.parse(JSON.stringify(calls.find(call => call.name === 'shareOrganizationConfigurationBatch').data));
  assert.ok(shared.requestId);
  assert.deepEqual(shared.items, [{ kind: 'authorization.schemes', sourceRecordId: role.id, sourceRevision: 'a'.repeat(64) }]);
  assert.deepEqual(shared.targetOrganizationIds, ['org-b']);
  assert.equal(workspace.data.tab, 'outgoing');
});

test('受限资格继承记录、字段和期限，实际原生方法保存回读且不混合第二资格', async () => {
  const source = fixture();
  source.state.isSuper = false; source.state.canManage = true;
  source.state.catalog[0].scopes.push('records'); source.state.catalog[0].fields = ['text'];
  const envelope = { capabilities: ['venue.bookings.read'], subjects: [{ kind: 'assignments', ids: ['job-a'] }], scopes: [{ kind: 'records', ids: ['record-a'] }], fields: ['text'], startsAt: '2026-01-01T00:00:00.000Z', endsAt: '2027-01-01T00:00:00.000Z' };
  source.state.delegationOptions = [{ id: 'delegation-a', name: '受限资格', version: 1, envelope }];
  source.state.schemes = [{ id: 'identity-a', name: '记录查看员', publishedVersion: 1, canEdit: false, capabilities: ['hr.departments.read'], publishedCapabilities: ['venue.bookings.read'] }];
  const page = pageHarness(source.api); await page.load();
  assert.equal(page.data.formAvailable, true); assert.equal(page.data.advanced, false);
  assert.equal(page.data.schemes.length, 2); assert.equal(page.data.inheritedPeriods.length, 2);
  page.openPersonnel({ currentTarget: { dataset: { kind: 'assignments' } } });
  page.confirmPersonnel({ detail: { keys: ['job-a'] } }); page.selectScheme({ detail: { value: 1 } });
  await page.review(); await page.save();
  assert.equal(source.state.rules[0].delegationId, 'delegation-a');
  assert.deepEqual(source.state.rules[0].policy.scopes, envelope.scopes);
  assert.deepEqual(source.state.rules[0].policy.fields, envelope.fields);
  assert.equal(source.state.rules[0].policy.endsAt, envelope.endsAt);
  const reopened = pageHarness(source.api, { id: 'rule-a' }); await reopened.load();
  assert.equal(reopened.data.advanced, false); assert.equal(reopened.data.draft.schemeId, 'identity-a');
  source.state.delegationOptions.push({ id: 'delegation-b', name: '另一资格', version: 1, envelope: { ...envelope, subjects: [{ kind: 'adminGrants', ids: ['grant-a'] }] } });
  const multiple = pageHarness(source.api); await multiple.load();
  assert.equal(multiple.data.formAvailable, false); await multiple.review();
  assert.equal(multiple.data.notice, require('../../shared/locales/zh-CN/authorization').chooseDelegation);
  await multiple.changeDelegation({ detail: { value: 2 } });
  assert.equal(multiple.data.canPickAssignments, false); assert.equal(multiple.data.canPickAdmins, true);
  multiple.onHide(); assert.equal(multiple.data.delegationOptions.length, 0); assert.equal(multiple.data.inheritedPeriods.length, 0);
});

test('动态岗位条件完整继承而不改成永久岗位编号', async () => {
  const source = fixture(); source.state.isSuper = false;
  source.state.delegationOptions = [{ id: 'dynamic', name: '动态资格', envelope: { capabilities: ['venue.bookings.read'], subjects: [{ kind: 'assignmentScope', dimensions: { departmentId: ['department-a'] } }], scopes: [{ kind: 'organization' }], fields: null } }];
  const page = pageHarness(source.api); await page.load();
  assert.equal(page.data.inheritedSubjects, true); assert.equal(page.data.canPickAssignments, false);
  assert.deepEqual(page.data.draft.policy.subjects, source.state.delegationOptions[0].envelope.subjects);
  source.state.delegationOptions[0].includesOwnRole = true;
  const blocked = pageHarness(source.api); await blocked.load(); await blocked.review();
  assert.equal(blocked.data.formAvailable, false);
  assert.equal(blocked.data.notice, require('../../shared/locales/zh-CN/authorization').delegationIncludesOwnRole);
  assert.equal(source.calls.some(item => item.name === 'previewAuthorizationRule'), false);
  const scheme = pageHarness(source.api, { kind: 'scheme' }); await scheme.load();
  assert.equal(scheme.data.formAvailable, true);
});

test('权限界面按业务折叠与搜索不修改原授权，隐藏清理派生资料', async () => {
  for (const relative of ['pages/authorizationEditor/authorizationEditor.json', 'components/authorization-dimensions/authorization-dimensions.json']) {
    const config = JSON.parse(fs.readFileSync(path.join(__dirname, '../../miniprogram/subpackages/org', relative), 'utf8'));
    assert.equal(config.usingComponents['ui-icon'], '/components/ui-icon/ui-icon');
  }
  const source = fixture();
  source.state.catalog.push({ key: 'hr.departments.read', resourceType: 'hr.departments', action: 'read', scopes: ['organization'], fields: [] });
  const page = pageHarness(source.api);
  await page.load();
  const draft = editor.createDraft();
  draft.policy.capabilities = ['venue.bookings.read'];
  draft.policy.scopes = [{ kind: 'organization' }];
  page.updateDraft(draft);
  assert.equal(page.data.capabilityBusinesses.length, 2);
  assert.equal(page.data.organizationSelected, true);
  assert.equal(page.data.selfSelected, false);
  page.searchCapabilities({ detail: { value: page.data.capabilityBusinesses[0].label } });
  assert.equal(page.data.capabilityBusinesses.length, 1);
  assert.deepEqual(Array.from(page.data.draft.policy.capabilities), ['venue.bookings.read']);
  page.chooseEffect({ currentTarget: { dataset: { effect: 'deny' } } });
  assert.equal(page.data.draft.policy.effect, 'deny');
  page.changeEnabled({ detail: { value: false } });
  assert.equal(page.data.draft.policy.enabled, false);
  page.onHide();
  assert.equal(page.data.capabilityBusinesses.length, 0);

  const home = pageHarness(source.api, {}, 'authorization');
  home._state = source.state;
  home.setData({ effective: [
    { capability: 'venue.bookings.read', grantState: 'granted' },
    { capability: 'hr.departments.read', grantState: 'granted' }
  ] });
  home.refreshEffectiveGroups();
  assert.equal(home.data.effectiveGroups.length, 2);
  home.setData({ keyword: home.data.ui.resources['hr.departments'] }); home.refreshEffectiveGroups();
  assert.equal(home.data.effectiveGroups.length, 1);
  assert.equal(home.data.effective.length, 2);
  home.onHide();
  assert.equal(home.data.effectiveGroups.length, 0);
});

test('小程序角色、自定义规则和委托可按模块或二级组选择，搜索和只看已选不改动组外权限', async () => {
  const source = fixture();
  source.state.unifiedIdentity = true;
  source.state.catalog.push(
    { key: 'venue.bookings.update', resourceType: 'venue.bookings', action: 'update', scopes: ['self'], fields: [] },
    { key: 'venue.bookingRules.read', resourceType: 'venue.bookingRules', action: 'read', scopes: ['organization'], fields: [] },
    { key: 'hr.departments.read', resourceType: 'hr.departments', action: 'read', scopes: ['organization'], fields: [] },
    { key: 'system.keys.manage', resourceType: 'system.keys', action: 'manage', classification: 'special', scopes: ['organization'], fields: [] });
  for (const kind of ['scheme', 'rule', 'delegation']) {
    const page = pageHarness(source.api, { kind, advanced: '1' }); await page.load();
    const toggle = (key, group) => page.toggleCapabilityGroup({ currentTarget: { dataset: { key, group } } });
    const choices = () => Array.from(page.data.draft.policy.capabilities).sort();
    const venue = page.data.capabilityBusinesses.find(item => item.key === 'venue');
    assert.equal(venue.total, 3);
    assert.equal(venue.groups.length, 2);
    assert.equal(venue.groups[0].total, 2);
    assert.ok(venue.groups[0].items[0].label.includes(copy.resources['venue.bookings']));
    assert.equal(page.data.capabilityBusinesses.some(item => item.key === 'system'), false);
    const moduleDisclosure = { currentTarget: { dataset: { key: 'editor:venue' } } };
    const subgroupDisclosure = { currentTarget: { dataset: { key: 'editor:venue/venueRecords', group: true } } };
    page.togglePermissionModule(subgroupDisclosure);
    assert.equal(page.data.expanded['editor:venue/venueRecords'], true);
    page.togglePermissionModule(subgroupDisclosure);
    assert.equal(page.data.expanded['editor:venue/venueRecords'], false);

    toggle('hr');
    toggle('venue');
    assert.equal(page.data.expanded['editor:venue'], undefined);
    assert.deepEqual(choices(), ['hr.departments.read', 'venue.bookingRules.read', 'venue.bookings.read', 'venue.bookings.update']);
    toggle('venue', 'venueRecords');
    assert.deepEqual(choices(), ['hr.departments.read', 'venue.bookingRules.read']);

    page.togglePermissionModule(moduleDisclosure);
    page.searchCapabilities({ detail: { value: copy.resources['venue.bookings'] } });
    assert.equal(page.data.capabilitySearchActive, true);
    page.togglePermissionModule(moduleDisclosure);
    assert.equal(page.data.searchCollapsed['editor:venue'], true);
    toggle('venue');
    assert.deepEqual(choices(), ['hr.departments.read', 'venue.bookingRules.read', 'venue.bookings.read', 'venue.bookings.update']);
    page.searchCapabilities({ detail: { value: '' } });
    assert.equal(page.data.expanded['editor:venue'], false);
    toggle('venue', 'venueRecords');
    page.switchCapabilityFilter({ currentTarget: { dataset: { filter: 'selected' } } });
    assert.deepEqual(Array.from(page.data.selectedCapabilityRows.map(item => item.key)).sort(), ['hr.departments.read', 'venue.bookingRules.read']);
    page.removeSelectedCapability({ currentTarget: { dataset: { key: 'venue.bookingRules.read' } } });
    assert.deepEqual(choices(), ['hr.departments.read']);
    page.switchCapabilityFilter({ currentTarget: { dataset: { filter: 'all' } } });
    assert.equal(page.data.capabilityBusinesses.find(item => item.key === 'venue').total, 3);
  }
});

test('小程序已选明细每页最多八项，移除末页唯一条目回到上一页', async () => {
  const source = fixture();
  source.state.unifiedIdentity = true;
  source.state.catalog = Array.from({ length: 9 }, (_, index) => ({
    key: 'venue.operation' + index + '.read', resourceType: 'venue.bookings', action: 'read', scopes: ['organization'], fields: []
  }));
  const page = pageHarness(source.api, { kind: 'scheme' });
  await page.load();
  const tap = dataset => ({ currentTarget: { dataset } });
  page.toggleCapabilityGroup(tap({ key: 'venue' }));
  page.switchCapabilityFilter(tap({ filter: 'selected' }));
  assert.equal(page.data.selectedCapabilityRows.length, 8);
  assert.equal(page.data.selectedCapabilityPages, 2);
  page.changeSelectedCapabilityPage(tap({ direction: '1' }));
  assert.equal(page.data.selectedCapabilityRows.length, 1);
  const active = page.data.selectedCapabilityRows[0].key;
  page.removeSelectedCapability(tap({ key: active }));
  assert.equal(page.data.selectedCapabilityPage, 1);
  assert.equal(page.data.selectedCapabilityPages, 1);
  assert.equal(page.data.selectedCapabilityRows.length, 8);
  assert.equal(page.data.draft.policy.capabilities.includes(active), false);
});

test('选择已发布角色后批量与单项均保持锁定，首页能单独展开发布及草稿权限', async () => {
  const source = fixture();
  source.state.unifiedIdentity = true;
  source.state.catalog.push(
    { key: 'venue.bookings.update', resourceType: 'venue.bookings', action: 'update', scopes: ['self'], fields: [] },
    { key: 'system.keys.manage', resourceType: 'system.keys', action: 'manage', systemControlled: true, classification: 'special', scopes: ['organization'], fields: [] });
  source.state.schemes = [{ id: 'role-a', name: '场地查阅角色', publishedVersion: 1,
    publishedCapabilities: ['venue.bookings.read'], capabilities: ['venue.bookings.update', 'system.keys.manage'] }];
  const page = pageHarness(source.api); await page.load();
  page.selectScheme({ detail: { value: 1 } });
  assert.equal(page.data.draft.schemeId, 'role-a');
  assert.deepEqual(page.data.capabilityBusinesses.flatMap(item => item.keys), ['venue.bookings.read']);
  page.capability({ currentTarget: { dataset: { key: 'venue.bookings.read' } } });
  page.toggleCapabilityGroup({ currentTarget: { dataset: { key: 'venue' } } });
  assert.deepEqual(Array.from(page.data.draft.policy.capabilities), ['venue.bookings.read']);

  const manager = pageHarness(source.api, { tab: 'schemes' }, 'authorization'); await manager.load();
  assert.deepEqual(Object.keys(manager.data.schemePermissions), []);
  manager.toggleDetails({ currentTarget: { dataset: { id: 'published:role-a' } } });
  manager.toggleDetails({ currentTarget: { dataset: { id: 'draft:role-a' } } });
  assert.deepEqual(manager.data.schemePermissions['published:role-a'].businesses.flatMap(item => item.keys), ['venue.bookings.read']);
  assert.deepEqual(manager.data.schemePermissions['draft:role-a'].businesses.flatMap(item => item.keys), ['venue.bookings.update', 'system.keys.manage']);
  manager.togglePermissionModule({ currentTarget: { dataset: { key: 'version:published:role-a:venue' } } });
  assert.equal(manager.data.expanded['version:published:role-a:venue'], true);
  assert.equal(manager.data.expanded['version:draft:role-a:venue'], undefined);
});

test('委托人只能批量选择上级授予的候选操作', async () => {
  const source = fixture();
  source.state.catalog.push({ key: 'venue.bookings.update', resourceType: 'venue.bookings', action: 'update', scopes: ['self'], fields: [] });
  const envelope = { subjects: [{ kind: 'assignments', ids: ['job-a'] }], capabilities: ['venue.bookings.read'], scopes: [{ kind: 'self' }], fields: null };
  Object.assign(source.state, { unifiedIdentity: true, isSuper: false, canManage: true, canManageDelegations: true,
    delegationOptions: [{ id: 'redelegate', name: '转授资格', allowRedelegation: true, envelope }] });
  const page = pageHarness(source.api, { kind: 'delegation' }); await page.load();
  assert.deepEqual(page.data.capabilityBusinesses.flatMap(item => item.keys), ['venue.bookings.read']);
  page.capability({ currentTarget: { dataset: { key: 'venue.bookings.update' } } });
  assert.deepEqual(Array.from(page.data.draft.policy.capabilities), []);
  page.toggleCapabilityGroup({ currentTarget: { dataset: { key: 'venue', group: 'venueRecords' } } });
  assert.deepEqual(Array.from(page.data.draft.policy.capabilities), ['venue.bookings.read']);
});

test('特殊权限草稿标明问题，移除后可以保存空草稿，再重新选择一般权限', async () => {
  const data = fixture();
  const blockedKey = 'system.keys.manage';
  data.state.unifiedIdentity = true;
  data.state.catalog.push({ key: blockedKey, resourceType: 'system.keys', action: 'manage', classification: 'special', scopes: [], fields: [] });
  data.state.schemes = [{ id: 'role-restricted', name: '历史角色', version: 3, publishedVersion: 1,
    publishedCapabilities: ['venue.bookings.read'], capabilities: [blockedKey], draftRestrictedCapabilities: [blockedKey],
    canEdit: true, canPublish: false }];
  const saved = [];
  const api = async input => {
    if (input.name !== 'saveAuthorizationScheme') return data.api(input);
    saved.push(JSON.parse(JSON.stringify(input.data)));
    const role = Object.assign({}, data.state.schemes[0], { version: 4, capabilities: input.data.capabilities,
      draftRestrictedCapabilities: [], canPublish: true });
    data.state.schemes[0] = role;
    return { status: 'success', scheme: role };
  };
  const home = pageHarness(api, { tab: 'schemes' }, 'authorization'); await home.load();
  assert.equal(home.data.schemes[0].draftRestrictedLabels[0].label, copy.capabilityDisplayNames[blockedKey]);
  const page = pageHarness(api, { kind: 'scheme', id: 'role-restricted' }); await page.load();
  assert.equal(page.data.schemeRestrictedOperations[0].label, copy.capabilityDisplayNames[blockedKey]);
  assert.deepEqual(page.data.capabilityBusinesses.flatMap(group => group.keys), ['venue.bookings.read']);
  await page.review();
  assert.equal(page.data.notice, copy.unified.schemePublishBlocked);
  assert.equal(saved.length, 0);
  page.removeSchemeBlockedCapabilities();
  assert.equal(page.data.schemeRestrictedOperations.length, 0);
  assert.equal(page.data.schemeNeedsGeneralCapability, false);
  await page.review();
  assert.equal(page.data.notice, '');
  assert.deepEqual(saved[0].capabilities, []);
  const empty = pageHarness(api, { kind: 'scheme', id: 'role-restricted' }); await empty.load();
  empty.toggleCapabilityGroup({ currentTarget: { dataset: { key: 'venue' } } });
  await empty.review();
  assert.deepEqual(saved[1], { identityModel: 'unified', id: 'role-restricted', version: 4, name: '历史角色',
    capabilities: ['venue.bookings.read'] });
  const reopened = pageHarness(api, { kind: 'scheme', id: 'role-restricted' }); await reopened.load();
  assert.equal(reopened.data.schemeRestrictedOperations.length, 0);
  assert.deepEqual(Array.from(reopened.data.draft.policy.capabilities), ['venue.bookings.read']);
});

test('草稿发布受限时仍可看历史，恢复受限有专用解释并禁止提交错误版本', async () => {
  const data = fixture();
  const blockedKey = 'system.keys.manage';
  data.state.unifiedIdentity = true;
  data.state.catalog.push({ key: blockedKey, resourceType: 'system.keys', action: 'manage', classification: 'special', scopes: [], fields: [] });
  data.state.schemes = [{ id: 'role-restricted', name: '历史角色', version: 4, capabilities: [blockedKey], canEdit: true }];
  const previews = [], publications = [];
  const api = async input => {
    if (input.name === 'previewAuthorizationScheme') {
      const version = input.data.restoreVersion;
      previews.push(version);
      if (!version || version === 3) return { status: 'authorization_special_capabilities', blockedCapabilityKeys: [blockedKey] };
      return { status: 'success', rules: [], roles: [], peopleCount: 0, roleCount: 0, capabilities: ['venue.bookings.read'] };
    }
    if (input.name === 'getAuthorizationSchemeVersions') return { status: 'success', versions: [
      { version: 3, capabilities: [blockedKey] }, { version: 2, capabilities: [blockedKey], blockedCapabilityKeys: [blockedKey] },
      { version: 1, capabilities: ['venue.bookings.read'] }
    ] };
    if (input.name === 'publishAuthorizationScheme') {
      publications.push(JSON.parse(JSON.stringify(input.data)));
      throw { code: 'authorization_special_capabilities', data: { blockedCapabilityKeys: [blockedKey] } };
    }
    return data.api(input);
  };
  const page = pageHarness(api, { kind: 'publish', id: 'role-restricted' }, 'authorizationChanges'); await page.load();
  assert.equal(page.data.ready, false);
  assert.equal(page.data.notice, copy.unified.schemePublishBlocked);
  assert.equal(page.data.blockedOperations[0].label, copy.capabilityDisplayNames[blockedKey]);
  assert.equal(page.data.versions.length, 3);
  assert.equal(page.data.versions.find(item => item.version === 2).blocked, true);
  await page.confirm(); assert.equal(publications.length, 0);
  page.editBlockedScheme();
  assert.equal(page.navigation[0], '/subpackages/org/pages/authorizationEditor/authorizationEditor?kind=scheme&id=role-restricted');

  const restore = version => page.previewVersion({ currentTarget: { dataset: { version } } });
  await restore(2); assert.deepEqual(previews, [undefined]);
  await restore(3);
  assert.equal(page.data.ready, false);
  assert.equal(page.data.notice, copy.unified.schemeRestoreBlocked);
  assert.equal(page.data.restoreVersion, 3);
  await page.confirm(); assert.equal(publications.length, 0);

  await restore(1); assert.equal(page.data.ready, true);
  await page.confirm();
  assert.deepEqual(publications, [{ id: 'role-restricted', version: 4, expectedRevision: 1, restoreVersion: 1, identityModel: 'unified' }]);
  assert.equal(page.data.ready, false);
  assert.equal(page.data.notice, copy.unified.schemeRestoreBlocked);
});

test('字段限制通过实际页面方法保存回读，取消全部选中不能放宽', async () => {
  const source = fixture();
  source.state.catalog[0].fields = ['text', 'sortOrder'];
  const page = pageHarness(source.api);
  await page.load();
  page.toggleAdvanced();
  const draft = editor.createDraft();
  draft.name = '指定字段';
  draft.policy.subjects = [{ kind: 'assignments', ids: ['job-a'] }];
  draft.policy.capabilities = ['venue.bookings.read'];
  draft.policy.scopes = [{ kind: 'organization' }];
  page.updateDraft(draft);
  page.field({ currentTarget: { dataset: { key: 'text' } } });
  assert.equal(page.data.fieldOptions[0].selected, true);
  await page.review(); await page.save();
  assert.deepEqual(source.state.rules[0].policy.fields, ['text']);
  const reopened = pageHarness(source.api, { id: 'rule-a' });
  await reopened.load();
  assert.equal(reopened.data.fieldOptions[0].selected, true);
  reopened.field({ currentTarget: { dataset: { key: 'text' } } });
  await reopened.review();
  assert.equal(reopened.data.preview, null);
  assert.equal(reopened.data.draft.policy.fields.length, 0);
  reopened.allFields();
  assert.equal(reopened.data.draft.policy.fields, null);
});

test('小程序真实页面方法完成选择、预览、保存和重新打开，原参数不丢条件', async () => {
  const data = fixture(); const page = pageHarness(data.api); await page.load();
  page.toggleAdvanced();
  page.nameInput({ detail: { value: '只查看本人借用' } });
  page.openPersonnel({ currentTarget: { dataset: { kind: 'assignments' } } });
  page.confirmPersonnel({ detail: { keys: ['job-a'] } });
  page.capability({ currentTarget: { dataset: { key: 'venue.bookings.read' } } });
  page.toggleScope({ currentTarget: { dataset: { kind: 'self' } } });
  await page.review();
  assert.equal(page.data.impactRows.length, 1);
  assert.equal(data.calls.filter(item => item.name === 'saveAuthorizationRule').length, 0);
  await page.save();
  const preview = data.calls.find(item => item.name === 'previewAuthorizationRule').data;
  const saved = data.calls.find(item => item.name === 'saveAuthorizationRule').data;
  assert.deepEqual(saved, { ...preview, identityModel: 'unified' });
  const reopen = pageHarness(data.api, { id: 'rule-a' }); await reopen.load();
  assert.equal(reopen.data.draft.name, '只查看本人借用');
  assert.deepEqual(reopen.data.draft.policy.subjects, [{ kind: 'assignments', ids: ['job-a'] }]);
  assert.deepEqual(reopen.data.draft.policy.scopes, [{ kind: 'self' }]);
});

test('实际权限使用岗位编号查询，清空选择恢复本人，隐藏后不恢复迟到目录', async () => {
  const data = fixture(); let hold = false, release;
  const waiting = new Promise(resolve => { release = resolve; });
  const inspections = [];
  const page = pageHarness(async input => {
    if (input.name === 'getEffectiveAuthorization') {
      inspections.push(JSON.parse(JSON.stringify(input.data)));
      return { status: 'success', capabilities: [] };
    }
    if (hold && input.name === 'getAuthorizationCandidates') await waiting;
    return data.api(input);
  }, {}, 'authorization');
  await page.load();
  await page.openInspection({ currentTarget: { dataset: { role: 'user' } } });
  assert.equal(data.calls.at(-1).data.purpose, 'inspection');
  page.confirmInspection({ detail: { keys: ['job-a'] } });
  assert.deepEqual(inspections.at(-1), { role: 'user', subjectId: 'job-a' });
  await page.openInspection({ currentTarget: { dataset: { role: 'user' } } });
  page.confirmInspection({ detail: { keys: [] } });
  assert.deepEqual(inspections.at(-1), {});
  hold = true;
  const request = page.openInspection({ currentTarget: { dataset: { role: 'admin' } } });
  page.onHide(); release(); await request;
  assert.equal(page.data.picker, ''); assert.equal(page.data.pickerOptions.length, 0);
  assert.equal(page._inspectionTarget, null);
});

test('仅获授查看权限的管理员只看到实际权限，不读取配置候选或显示编辑入口', async () => {
  const data = fixture(); data.state.canManage = false;
  const page = pageHarness(async input => input.name === 'getEffectiveAuthorization'
    ? { status: 'success', capabilities: [] } : data.api(input), {}, 'authorization');
  await page.load();
  assert.equal(page.data.tab, 'effective');
  assert.deepEqual(Array.from(page.data.tabs), ['effective']);
  assert.equal(data.calls.some(item => item.name === 'getAuthorizationCandidates'), false);
});

test('管理身份选择使用授权编号，清空后保留空条件并禁止提交', async () => {
  const data = fixture(); const page = pageHarness(data.api); await page.load();
  page.openPersonnel({ currentTarget: { dataset: { kind: 'adminGrants' } } });
  page.confirmPersonnel({ detail: { keys: ['grant-a'] } });
  assert.deepEqual(page.data.draft.policy.subjects, [{ kind: 'adminGrants', ids: ['grant-a'] }]);
  page.openPersonnel({ currentTarget: { dataset: { kind: 'adminGrants' } } });
  page.confirmPersonnel({ detail: { keys: [] } });
  page.nameInput({ detail: { value: '测试' } });
  assert.equal(editor.validation(page.data.draft, data.state.catalog), 'invalidPolicy');
  await page.review();
  assert.equal(data.calls.some(item => item.name === 'previewAuthorizationRule'), false);
});

test('页面隐藏后丢弃迟到目录和旧草稿', async () => {
  const data = fixture(); let release;
  const waiting = new Promise(resolve => { release = resolve; });
  const page = pageHarness(async input => { await waiting; return data.api(input); });
  const load = page.load(); page.onHide(); release(); await load;
  assert.equal(page.data.ready, false); assert.equal(page.data.draft, null); assert.equal(page.data.capabilityBusinesses.length, 0);
});

test('岗位范围与期限只修改对应条件，未填写完整日期不能被当成无限期', async () => {
  const data = fixture(); const page = pageHarness(data.api); await page.load();
  page.addGroup({ currentTarget: { dataset: { part: 'subjects' } } });
  page.dimensions({ currentTarget: { dataset: { part: 'subjects', index: 0 } }, detail: { value: { departmentId: ['department-a'] } } });
  assert.deepEqual(page.data.draft.policy.subjects, [{ kind: 'assignmentScope', dimensions: { departmentId: ['department-a'] } }]);
  page.period({ currentTarget: { dataset: { key: 'startsAt', field: 'date' } }, detail: { value: '2026-11-01' } });
  assert.equal(page.data.draft.policy.startsAt, '');
  page.toggleScope({ currentTarget: { dataset: { kind: 'self' } } });
  assert.equal(page.data.periods.find(item => item.key === 'startsAt').date, '2026-11-01');
  page.period({ currentTarget: { dataset: { key: 'startsAt', field: 'time' } }, detail: { value: '09:00' } });
  assert.equal(page.data.draft.policy.startsAt, '2026-11-01T09:00:00.000Z');
});

test('普通权限分配分别保存角色持有人和可授对象，回读与清空不会混淆两者', async () => {
  const data = fixture();
  data.state.unifiedIdentity = true;
  data.state.catalog.push({ ...data.state.catalog[0], key: 'assign:venue.bookings.read', allocationCapability: 'venue.bookings.read' });
  data.directory.assignments.push({ assignmentId: 'job-b', name: '成员乙' });
  data.state.schemes = [{ id: 'allocator', name: '场地分配员', publishedVersion: 1, publishedCapabilities: ['assign:venue.bookings.read'] }];
  const page = pageHarness(data.api); await page.load();
  page.nameInput({ detail: { value: '场地分配' } });
  page.openPersonnel({ currentTarget: { dataset: { kind: 'assignments' } } });
  page.confirmPersonnel({ detail: { keys: ['job-a'] } });
  page.selectScheme({ detail: { value: 1 } });
  assert.equal(page.data.hasAllocationPermissions, true);
  page.openPersonnel({ currentTarget: { dataset: { kind: 'allocationSubjects' } } });
  page.confirmPersonnel({ detail: { keys: ['job-b'] } });
  page.toggleScope({ currentTarget: { dataset: { kind: 'self' } } });
  await page.review();
  assert(page.data.preview, page.data.notice);
  await page.save();
  const saved = data.calls.find(item => item.name === 'saveAuthorizationRule').data;
  assert.deepEqual(saved.policy.subjects, [{ kind: 'assignments', ids: ['job-a'] }]);
  assert.deepEqual(saved.policy.allocationSubjects, [{ kind: 'assignments', ids: ['job-b'] }]);
  assert.deepEqual(saved.policy.capabilities, ['assign:venue.bookings.read']);
  assert.equal(data.calls.some(item => item.name === 'saveAuthorizationDelegation'), false);
  const reopen = pageHarness(data.api, { id: 'rule-a' }); await reopen.load();
  assert.deepEqual(reopen.data.draft.policy, saved.policy);
  assert.equal(reopen.data.sections.allocationSubjects[0].lines[0].value, '成员乙');
  reopen.openPersonnel({ currentTarget: { dataset: { kind: 'allocationSubjects' } } });
  reopen.confirmPersonnel({ detail: { keys: [] } });
  const previews = data.calls.filter(item => item.name === 'previewAuthorizationRule').length;
  await reopen.review();
  assert.equal(data.calls.filter(item => item.name === 'previewAuthorizationRule').length, previews);
  assert.deepEqual(reopen.data.draft.policy.subjects, saved.policy.subjects);
});

test('分配来源不按旧转授开关另设资格，完整来源编号透传', async () => {
  const data = fixture();
  const envelope = { subjects: [{ kind: 'assignments', ids: ['job-a'] }], capabilities: ['venue.bookings.read', 'assign:venue.bookings.read'], scopes: [{ kind: 'self' }], fields: null };
  Object.assign(data.state, { unifiedIdentity: true, isSuper: false, canManage: true,
    delegationOptions: [{ id: 'opaque:hashed-source', name: '分配来源', allowRedelegation: false, envelope },
      { id: 'another-source', name: '另一来源', allowRedelegation: true, envelope }] });
  const page = pageHarness(data.api); await page.load();
  assert.equal(page.data.ready, true);
  assert.deepEqual(Array.from(page.data.delegationOptions, option => option.id), ['', 'opaque:hashed-source', 'another-source']);
  await page.changeDelegation({ detail: { value: 1 } });
  assert.equal(page.data.formAvailable, true);
  assert.equal(page.data.draft.delegationId, 'opaque:hashed-source');
  const wxml = fs.readFileSync(path.join(__dirname, '../../miniprogram/subpackages/org/pages/authorizationEditor/authorizationEditor.wxml'), 'utf8');
  assert.ok(wxml.includes('canPickAdmins ? ui.chooseRole : (unified ? ui.unified.selectRecipientPosts : ui.selectRecipientAssignment)'));
  assert.equal(wxml.includes('changeRedelegation'), false);
  assert.equal(wxml.includes('ui.unified.allowRedelegation'), false);
});

test('只有查询资格时深链编辑不读取配置候选也不展示表单', async () => {
  const data = fixture(); data.state.canManage = false;
  for (const kind of ['rule', 'scheme', 'delegation']) {
    const page = pageHarness(data.api, { kind }); await page.load();
    assert.equal(page.data.ready, false);
    assert.equal(page.data.notice, require('../../shared/locales/zh-CN/authorization').allocationUnavailable);
  }
  assert.equal(data.calls.some(item => item.name === 'getAuthorizationCandidates'), false);
});

test('移除最后一项分配权限后，请求不携带已隐藏的可授对象', () => {
  const data = fixture();
  const draft = editor.createDraft();
  Object.assign(draft, { name: '普通读取' });
  Object.assign(draft.policy, { subjects: [{ kind: 'assignments', ids: ['job-a'] }], capabilities: ['venue.bookings.read'], scopes: [{ kind: 'self' }], allocationSubjects: [{ kind: 'assignments', ids: ['job-b'] }] });
  assert.equal(editor.request(draft, 1, data.state.catalog, true).policy.allocationSubjects, undefined);
  assert.deepEqual(draft.policy.allocationSubjects, [{ kind: 'assignments', ids: ['job-b'] }]);
});

test('禁止分配保留指定对象边界，主动清空后才使用全部可授对象', () => {
  const data = fixture();
  data.state.catalog.push({ ...data.state.catalog[0], key: 'assign:venue.bookings.read', allocationCapability: 'venue.bookings.read' });
  const draft = editor.createDraft({ name: '限定禁止', policy: { effect: 'deny', enabled: true,
    subjects: [{ kind: 'assignments', ids: ['job-a'] }], capabilities: ['assign:venue.bookings.read'],
    allocationSubjects: [{ kind: 'assignments', ids: ['job-b'] }], scopes: [{ kind: 'self' }], fields: null } });
  assert.equal(editor.hasAllocationPermissions(draft, data.state.catalog), true);
  assert.deepEqual(editor.request(draft, 1, data.state.catalog, true).policy.allocationSubjects, draft.policy.allocationSubjects);
  draft.policy.allocationSubjects = [];
  assert.equal(editor.request(draft, 1, data.state.catalog, true).policy.allocationSubjects, undefined);
  draft.policy.effect = 'allow';
  assert.equal(editor.validation(draft, data.state.catalog, true), 'invalidPolicy');
});

test('规则批量选择随筛选清空，删除页逐条列出版本并确认后提交', async () => {
  const data = fixture();
  const policy = { effect: 'allow', enabled: true, subjects: [{ kind: 'assignments', ids: ['job-a'] }],
    capabilities: ['venue.bookings.read'], scopes: [{ kind: 'self' }], fields: null };
  data.state.rules = [{ id: 'rule-a', version: 1, name: '规则甲', policy }, { id: 'rule-b', version: 2, name: '规则乙', policy }];
  const page = pageHarness(data.api, {}, 'authorization'); await page.load();
  page.toggleSelection(); page.selectRule({ currentTarget: { dataset: { id: 'rule-a' } } });
  page.search({ detail: { value: '规则乙' } }); page.selectShown();
  assert.deepEqual(Object.keys(page.data.selectedRules), ['rule-b']);
  page.clearSelection(); assert.equal(page.data.selectedCount, 0);
  let previewed, saved;
  const changes = pageHarness(async input => {
    if (input.name === 'previewAuthorizationRuleDeletion') {
      previewed = JSON.parse(JSON.stringify(input.data));
      return { status: 'success', peopleCount: 1, roleCount: 1,
        rules: data.state.rules.map(rule => ({ ...rule, impact: { before: rule.policy, roles: [] } })) };
    }
    if (input.name === 'deleteAuthorizationRules') { saved = JSON.parse(JSON.stringify(input.data)); return { status: 'success' }; }
    return data.api(input);
  }, { kind: 'delete', ids: JSON.stringify(['rule-a', 'rule-b']) }, 'authorizationChanges');
  await changes.load();
  assert.deepEqual(Array.from(changes.data.cards, item => item.name), ['规则甲', '规则乙']);
  assert.equal(saved, undefined); await changes.confirm();
  assert.deepEqual(saved, { ...previewed, identityModel: 'unified' });
  assert.deepEqual(saved.rules, [{ id: 'rule-a', version: 1 }, { id: 'rule-b', version: 2 }]);
});

test('删除委托先显示具体分配人和范围，取消不写入，确认使用同一版本', async () => {
  const data = fixture();
  const delegation = { id: 'delegation-a', name: '借用分配', version: 3, enabled: true,
    subjects: [{ kind: 'adminGrants', ids: ['grant-a'] }], envelope: { effect: 'allow', enabled: true,
      subjects: [{ kind: 'assignments', ids: ['job-a'] }], capabilities: ['venue.bookings.read'], scopes: [{ kind: 'self' }], fields: null } };
  data.state.delegations = [delegation];
  let removed = 0, deletionPreview;
  const api = async input => {
    if (input.name === 'previewAuthorizationDelegationDeletion') {
      deletionPreview = JSON.parse(JSON.stringify(input.data));
      return { status: 'success', delegation, impact: { peopleCount: 1, roleCount: 1,
        roles: [{ role: 'admin', subjectId: 'grant-a', name: '管理员甲' }] } };
    }
    if (input.name === 'deleteAuthorizationDelegation') {
      assert.deepEqual(JSON.parse(JSON.stringify(input.data)), { ...deletionPreview, identityModel: 'unified' }); removed++;
      return { status: 'success' };
    }
    return data.api(input);
  };
  const page = pageHarness(api, { kind: 'deleteDelegation', id: delegation.id }, 'authorizationChanges');
  await page.load();
  assert.equal(page.data.ready, true);
  assert.equal(page.data.cards[0].roles[0].name, '管理员甲');
  assert.equal(page.data.targetName, '借用分配');
  page.cancel(); assert.equal(removed, 0);
  const reopen = pageHarness(api, { kind: 'deleteDelegation', id: delegation.id }, 'authorizationChanges');
  await reopen.load(); await reopen.confirm();
  assert.equal(removed, 1);
  assert.deepEqual(deletionPreview, { id: delegation.id, version: 3, expectedRevision: 1 });
});


test('授权维度和分配筛选单列部门标签，同名组按原 ID 独立选择、取消与筛选', async () => {
  const data = fixture();
  data.directory.dimensions = { workGroupId: [
    { id: 'a', name: '联络组', departmentName: '甲部' }, { id: 'b', name: '联络组', departmentName: '乙部' }
  ] };
  Object.assign(data.directory.assignments[0], { workGroupId: 'a', workGroupName: '联络组', departmentName: '甲部' });
  const file = path.join(__dirname, '../../miniprogram/subpackages/org/components/authorization-dimensions/authorization-dimensions.js');
  let definition;
  vm.runInNewContext(fs.readFileSync(file, 'utf8'), { Component(value) { definition = value; }, require: createRequire(file) }, { filename: file });
  const component = { ...definition.methods, data: {}, properties: { value: {}, directory: data.directory },
    setData(patch) { Object.assign(this.data, patch); },
    triggerEvent(type, detail) { assert.equal(type, 'change'); this.properties.value = detail.value; this.refresh(); } };
  component.refresh();
  const options = () => component.data.groups.find(item => item.key === 'workGroupId').items;
  assert.deepEqual(Array.from(options(), item => [item.id, item.name, item.departmentName]), [['a', '联络组', '甲部'], ['b', '联络组', '乙部']]);
  const toggle = id => component.choose({ currentTarget: { dataset: { key: 'workGroupId', id } } });
  toggle('b');
  assert.deepEqual(Array.from(component.properties.value.workGroupId), ['b']);
  assert.deepEqual(Array.from(options(), item => item.selected), [false, true]);
  toggle('b');
  assert.equal(component.properties.value.workGroupId, undefined);

  data.state.rules = [{ id: 'r', policy: { effect: 'allow', enabled: true, subjects: [{kind: 'assignments', ids: ['job-a']}],
    capabilities: ['venue.bookings.read'], scopes: [{ kind: 'self' }] } }];
  const page = pageHarness(data.api, {}, 'authorization');
  await page.load();
  const filter = value => page.filterAllocations({ currentTarget: { dataset: { key: 'workGroupId' } }, detail: { value } });
  filter('2'); assert.equal(page.data.allocationFilters.workGroupId, 'b'); assert.equal(page.data.allocations.length, 0);
  filter('1'); assert.equal(page.data.allocationFilters.workGroupId, 'a'); assert.equal(page.data.allocations.length, 1);
  filter('0'); assert.equal(page.data.allocationFilters.workGroupId, ''); assert.equal(page.data.allocations.length, 1);
  page.onHide();
  assert.equal(page.data.allocationFilterFields.length, 0);
  assert.equal(page._directory, null);
});

test('分配组合筛选与翻页清空批量选择，删除前排除隐藏和只读记录', async () => {
  const data = fixture();
  const policy = { effect: 'allow', enabled: true, subjects: [{ kind: 'assignments', ids: ['job-a'] }], capabilities: ['venue.bookings.read'], scopes: [{ kind: 'self' }], fields: null };
  data.state.schemes = [{ id: 'role', name: '权限角色', capabilities: ['venue.bookings.read'] }];
  data.state.rules = Array.from({ length: 22 }, (_, index) => ({ id: 'row-' + index, schemeId: 'role', name: '分配' + index, policy, canEdit: index !== 0 }));
  const page = pageHarness(data.api, {}, 'authorization'); await page.load();
  page.toggleSelection(); page.selectShown();
  assert.equal(page.data.selectedCount, 19);
  page.changeAllocationPage({ currentTarget: { dataset: { direction: 1 } } });
  assert.equal(page.data.selectedCount, 0);
  page.selectShown(); assert.equal(page.data.selectedCount, 2);
  page.filterAllocations({ currentTarget: { dataset: { key: 'state' } }, detail: { value: 1 } });
  assert.equal(page.data.selectedCount, 0); assert.equal(page.data.allocationPage, 1);
  page.setData({ selectedRules: { 'row-0': true, 'row-1': true, 'row-21': true }, selectedCount: 3 });
  page.deleteSelected();
  const query = page.navigation[0].split('ids=')[1];
  assert.deepEqual(JSON.parse(decodeURIComponent(query)), ['row-1']);
});

test('分配条件保持在原页签，查询其他工作角色不受分配搜索影响', async () => {
  const data = fixture();
  data.state.rules = [{ id: 'rule-a', policy: { effect: 'allow', enabled: true, subjects: [{ kind: 'assignments', ids: ['job-a'] }],
    capabilities: ['venue.bookings.read'], scopes: [{ kind: 'self' }] } }];
  data.state.schemes = [{ id: 'role-a', name: '角色甲', capabilities: ['venue.bookings.read'] }];
  const page = pageHarness(async input => input.name === 'getEffectiveAuthorization'
    ? { status: 'success', capabilities: [{ capability: 'venue.bookings.read', grantState: 'granted' }] }
    : data.api(input), {}, 'authorization');
  await page.load();
  const switchTo = tab => page.switchTab({ currentTarget: { dataset: { tab } } });
  page.search({ detail: { value: '成员甲' } });
  page.toggleSelection();
  page.selectShown();
  assert.equal(page.data.selectedCount, 1);
  switchTo('schemes');
  assert.equal(page.data.keyword, '');
  assert.equal(page.data.schemes.length, 1);
  page.search({ detail: { value: '角色甲' } });
  await switchTo('effective');
  assert.equal(page.data.keyword, '');
  assert.equal(page.data.effectiveGroups.length, 1);
  switchTo('rules');
  assert.equal(page.data.keyword, '成员甲');
  assert.equal(page.data.allocations.length, 1);
  assert.equal(page.data.selecting, false);
  assert.equal(page.data.selectedCount, 0);
});

test('指定岗位查询中收回他人查询权限，重读仅核对本人并清除上一次姓名', async () => {
  const data = fixture(), queries = [];
  data.state.canManage = false;
  const page = pageHarness(async input => {
    if (input.name !== 'getEffectiveAuthorization') return data.api(input);
    queries.push(JSON.parse(JSON.stringify(input.data)));
    return { status: 'success', capabilities: [] };
  }, {}, 'authorization');
  await page.load();
  await page.openInspection({ currentTarget: { dataset: { role: 'user' } } });
  page.confirmInspection({ detail: { keys: ['job-a'] } });
  assert.deepEqual(queries.at(-1), { role: 'user', subjectId: 'job-a' });
  data.state.canInspectOthers = false;
  await page.load();
  assert.deepEqual(queries.at(-1), {});
  assert.equal(page.data.inspectionLabel, copy.ownRole);
  assert.equal(page.data.inspectingOther, false);
  assert.equal(page._inspectionTarget, null);
  assert.equal(page.data.canInspectOthers, false);
  assert.deepEqual(Array.from(page.data.tabs), ['effective']);
  assert.equal(data.calls.filter(item => item.name === 'getAuthorizationCandidates').length, 1);
});

test('切离实际权限后迟到的指定岗位目录不会弹窗，重新显示时旧权限不可见', async () => {
  const data = fixture();
  let release;
  const waiting = new Promise(resolve => { release = resolve; });
  const page = pageHarness(async input => {
    if (input.name === 'getEffectiveAuthorization') return { status: 'success', capabilities: [] };
    if (input.data.purpose === 'inspection') await waiting;
    return data.api(input);
  }, {}, 'authorization');
  await page.load();
  await page.switchTab({ currentTarget: { dataset: { tab: 'effective' } } });
  const pending = page.openInspection({ currentTarget: { dataset: { role: 'user' } } });
  page.switchTab({ currentTarget: { dataset: { tab: 'rules' } } });
  release();
  await pending;
  assert.equal(page.data.picker, '');
  assert.equal(page.data.pickerOptions.length, 0);
  assert.equal(page.data.candidateLoading, false);
  page.onHide();
  assert.equal(page.data.canInspectOthers, false);
  assert.equal(page.data.canManage, false);
  assert.equal(page.data.tabs.length, 0);
  assert.equal(page.data.previewOnly, false);
  data.state.canManage = false;
  data.state.canInspectOthers = false;
  page._active = true;
  await page.load();
  assert.deepEqual(Array.from(page.data.tabs), ['effective']);
  assert.equal(page.data.inspectingOther, false);
});

test('已失效的指定岗位不能被当成清空选择，取消也不查询', async () => {
  const data = fixture(), queries = [];
  data.state.canManage = false;
  const page = pageHarness(async input => {
    if (input.name !== 'getEffectiveAuthorization') return data.api(input);
    queries.push(input.data);
    return { status: 'success', capabilities: [] };
  }, {}, 'authorization');
  await page.load();
  const pick = () => page.openInspection({ currentTarget: { dataset: { role: 'user' } } });
  await pick();
  page.closeInspection();
  assert.equal(queries.length, 1);
  await pick();
  page.confirmInspection({ detail: { keys: ['removed-job'] } });
  assert.equal(queries.length, 1);
  assert.equal(page._inspectionTarget || null, null);
  assert.equal(page.data.picker, '');
});

test('权限分配常用和高级筛选共用横滑选项，收起后仍可取消已选条件', () => {
  const source = fs.readFileSync(path.join(__dirname, '../../miniprogram/subpackages/org/pages/authorization/authorization.wxml'), 'utf8');
  assert.ok(source.includes('<list-filter-row label="{{item.label}}" range="{{item.options}}" range-key="name" value="{{item.index}}" data-key="{{item.key}}" bindchange="filterAllocations"'));
  assert.ok(source.includes('!item.more || moreAllocationFilters || item.index > 0'));
  assert.ok(!source.includes('<picker range="{{item.options}}"'));
});

test('管理岗位换为普通岗位，旧岗位的查询结果和姓名不能回填到新岗位', async () => {
  const data = fixture();
  let release;
  const waiting = new Promise(resolve => { release = resolve; });
  const sessionFile = path.resolve(__dirname, '../../miniprogram/utils/orgSession.js');
  const session = { exports: {} };
  const snapshot = { orgId: 'org-a', role: 'admin', contextId: 'admin-a', version: 1 };
  vm.runInNewContext(fs.readFileSync(sessionFile, 'utf8'), {
    module: session, require: createRequire(sessionFile), getApp: () => ({ globalData: { __authSessionSnapshot: snapshot } })
  }, { filename: sessionFile });
  const page = pageHarness(async input => {
    if (input.name !== 'getEffectiveAuthorization') return data.api(input);
    if (input.data.subjectId) {
      await waiting;
      return { status: 'success', capabilities: [{ capability: 'venue.bookings.read', grantState: 'granted' }] };
    }
    return { status: 'success', capabilities: [] };
  }, {}, 'authorization', undefined, session.exports);
  page.onShow();
  await new Promise(resolve => setImmediate(resolve));
  await page.switchTab({ currentTarget: { dataset: { tab: 'effective' } } });
  await page.openInspection({ currentTarget: { dataset: { role: 'user' } } });
  const pending = page.confirmInspection({ detail: { keys: ['job-a'] } });
  assert.ok(page.data.inspectionLabel.includes('成员甲'));
  page.search({ detail: { value: '成员甲' } });
  page.onHide();
  Object.assign(snapshot, { role: 'user', contextId: 'job-b', version: 2 });
  Object.assign(data.state, { canManage: false, canInspectOthers: false, isSuper: false });
  page.onShow();
  assert.equal(page.data.tabs.length, 0);
  assert.equal(page.data.canInspectOthers, false);
  await new Promise(resolve => setImmediate(resolve));
  release();
  await pending;
  assert.equal(page.data.heroTone, 'blue');
  assert.equal(page.data.keyword, '');
  assert.equal(page.data.inspectionLabel, copy.ownRole);
  assert.equal(page.data.inspectionLoaded, true);
  assert.equal(page.data.effective.length, 0);
  assert.deepEqual(Array.from(page.data.tabs), ['effective']);
});

async function scopeEditorFixture() {
  const data = fixture();
  Object.assign(data.state, { mode: 'enforced', unifiedIdentity: true, roleBindingOnly: true });
  data.state.schemes = [{ id: 'role', name: '示例角色', publishedVersion: 1, publishedCapabilities: ['venue.bookings.read'] }];
  data.directory.dimensions = {
    natureId: [{ id: 'n', name: 'N' }],
    departmentId: [{ id: 'd', name: 'D' }, { id: 'e', name: 'E' }],
    workGroupId: [{ id: 'd1', name: 'M', departmentId: 'd' }, { id: 'e1', name: 'M', departmentId: 'e' }]
  };
  const page = pageHarness(data.api);
  await page.load();
  const tap = dataset => ({ currentTarget: { dataset } });
  page.openPersonnel(tap({ kind: 'assignments' }));
  page.confirmPersonnel({ detail: { keys: ['job-a'] } });
  page.selectScheme({ detail: { value: 1 } });
  const file = path.join(__dirname, '../../miniprogram/subpackages/org/components/authorization-dimensions/authorization-dimensions.js');
  let definition;
  vm.runInNewContext(fs.readFileSync(file, 'utf8'), { Component(value) { definition = value; }, require: createRequire(file) }, { filename: file });
  const scopes = () => JSON.parse(JSON.stringify(page.data.draft.policy.scopes));
  const indexed = object => Object.fromEntries(Object.entries(object || {}).map(([key, value]) =>
    [key, Array.isArray(value) ? Object.assign({}, value) : value]));
  const choose = (index, key, id) => {
    const component = { ...definition.methods, data: {}, properties: {
      value: indexed(scopes()[index].dimensions), fixed: indexed(page.data.sections.scopes[index].fixed),
      directory: data.directory, relative: page.data.allowRelative
    }, setData(patch) { Object.assign(this.data, patch); },
    triggerEvent(type, detail) {
      assert.equal(type, 'change');
      page.dimensions({ ...tap({ part: 'scopes', index }), detail });
    } };
    component.refresh();
    if (id) assert.ok(component.data.groups.find(row => row.key === key).items.some(item => item.id === id));
    return component.choose(tap(id ? { key, id } : { key, same: true }));
  };
  const add = () => page.addGroup(tap({ part: 'scopes' }));
  const remove = index => page.removeGroup(tap({ part: 'scopes', index }));
  const toggle = kind => page.toggleScope(tap({ kind }));
  return { data, page, scopes, add, remove, choose, toggle };
}

test('授权编辑从本组织切换到岗位条件后，模拟保存和回读仅保留选中的范围', async () => {
  const { data, page, add, choose, toggle } = await scopeEditorFixture();
  toggle('organization'); add();
  const index = page.data.draft.policy.scopes.findIndex(item => item.kind === 'assignmentScope');
  await choose(index, 'natureId', 'n');
  await choose(index, 'departmentId', 'd');
  await choose(index, 'workGroupId', 'd1');
  await page.review(); await page.save();
  const again = pageHarness(data.api, { id: 'rule-a' });
  await again.load();
  const saved = again.data.draft.policy.scopes;
  const { scopeMatches } = require('../src/core/services/authorizationPolicy');
  const matches = (departmentId, workGroupId) => saved.some(scope => scopeMatches(scope, {}, {
    organizationId: 'org', assignment: { active: true, organizationId: 'org', natureId: 'n', departmentId, workGroupId }
  }, 'allow'));
  assert.equal(matches('d', 'd1'), true);
  assert.equal(matches('e', 'e1'), false);
  assert.deepEqual(saved, [{ kind: 'assignmentScope', dimensions: { natureId: ['n'], departmentId: ['d'], workGroupId: ['d1'] } }]);
});

test('授权编辑取消同本人后还原多选，预览不提交手选备份，删除前组不串用其他条件', async () => {
  const { data, page, scopes, add, remove, choose, toggle } = await scopeEditorFixture();
  toggle('self'); add(); add();
  for (const index of [1, 2]) {
    await choose(index, 'natureId', 'n');
    await choose(index, 'departmentId', index === 1 ? 'd' : 'e');
    if (index === 2) await choose(index, 'departmentId', 'd');
    await choose(index, 'workGroupId', index === 1 ? 'd1' : 'e1');
    if (index === 2) await choose(index, 'workGroupId', 'd1');
    await choose(index, 'departmentId');
    await choose(index, 'workGroupId');
  }
  await page.review();
  const preview = data.calls.find(item => item.name === 'previewAuthorizationRule');
  assert.deepEqual(preview.data.policy.scopes.slice(1), [1, 2].map(() => ({
    kind: 'assignmentScope', dimensions: { natureId: ['n'], departmentId: 'same', workGroupId: 'same' }
  })));
  page.revise(); toggle('self'); remove(0);
  await choose(0, 'departmentId'); await choose(0, 'workGroupId');
  assert.deepEqual(scopes()[0].dimensions, { natureId: ['n'], departmentId: ['e', 'd'], workGroupId: ['e1', 'd1'] });
  page.cancel();
  assert.equal(data.calls.some(item => item.name === 'saveAuthorizationRule'), false);
});

test('授权编辑恢复手选组时遇到部门冲突，取消保留原条件，确认仅移走冲突组', async t => {
  const { scopes, add, choose } = await scopeEditorFixture();
  let confirm = false;
  const modal = t.mock.method(require('../../miniprogram/utils/appToast'), 'showModal', async () => ({ confirm }));
  add();
  await choose(0, 'natureId', 'n');
  await choose(0, 'workGroupId', 'd1'); await choose(0, 'workGroupId', 'e1');
  await choose(0, 'workGroupId'); await choose(0, 'departmentId', 'd');
  const before = scopes();
  await choose(0, 'workGroupId');
  assert.deepEqual(scopes(), before);
  confirm = true; await choose(0, 'workGroupId');
  assert.equal(modal.mock.callCount(), 2);
  assert.deepEqual(scopes()[0].dimensions, { natureId: ['n'], workGroupId: ['d1'], departmentId: ['d'] });
});

test('授权编辑恢复手选部门时复核新选组，清空后再切换不复活旧值', async t => {
  const { scopes, add, choose } = await scopeEditorFixture();
  let confirm = false;
  t.mock.method(require('../../miniprogram/utils/appToast'), 'showModal', async () => ({ confirm }));
  add();
  await choose(0, 'natureId', 'n'); await choose(0, 'departmentId', 'd');
  await choose(0, 'departmentId'); await choose(0, 'workGroupId', 'e1');
  const before = scopes();
  await choose(0, 'departmentId');
  assert.deepEqual(scopes(), before);
  confirm = true; await choose(0, 'departmentId');
  assert.deepEqual(scopes()[0].dimensions, { natureId: ['n'], departmentId: ['d'] });
  await choose(0, 'departmentId', 'd');
  await choose(0, 'departmentId'); await choose(0, 'departmentId');
  assert.deepEqual(scopes()[0].dimensions, { natureId: ['n'] });
});

async function editorPreviewFixture(apiOverride, session) {
  const data = fixture();
  const api = apiOverride ? input => apiOverride(input, data) : data.api;
  const page = pageHarness(api, {}, 'authorizationEditor', undefined, session);
  await page.load();
  page.toggleAdvanced();
  page.nameInput({ detail: { value: '只查看本人借用' } });
  page.openPersonnel({ currentTarget: { dataset: { kind: 'assignments' } } });
  page.confirmPersonnel({ detail: { keys: ['job-a'] } });
  page.capability({ currentTarget: { dataset: { key: 'venue.bookings.read' } } });
  page.toggleScope({ currentTarget: { dataset: { kind: 'self' } } });
  return { page, data, writes: () => data.calls.filter(row => row.name === 'saveAuthorizationRule') };
}

test('核对后换岗，确认不能沿用旧岗位的分配数据', async t => {
  const modal = t.mock.method(require('../../miniprogram/utils/appToast'), 'showModal', async () => ({}));
  let role = 'role-a';
  const session = {
    beginRequest: () => ({ role }), isRequestCurrent: (_, req) => req.role === role,
    getSnapshot: () => ({ role }), isCurrent: snapshot => snapshot.role === role, invalidateRequests() {}
  };
  const { page, writes } = await editorPreviewFixture(null, session);
  await page.review();
  assert.ok(page.data.preview);
  role = 'role-b';
  await page.save();
  assert.equal(writes().length, 0);
  assert.equal(page.data.preview, null);
  assert.equal(page.data.ready, false);
  assert.equal(modal.mock.callCount(), 1);
});

test('核对后重新拉取编辑资格，原核对结果和确认入口一起作废', async () => {
  const { page, data, writes } = await editorPreviewFixture();
  await page.review();
  assert.ok(page.data.preview);
  data.state.canManage = false;
  await page.load();
  await page.save();
  assert.equal(writes().length, 0);
  assert.equal(page.data.ready, false);
  assert.equal(page.data.preview, null);
  assert.equal(page._previewRequest, null);
});

test('保存成功后尚未返回上页，再次点击不重复提交', async () => {
  const { page, data, writes } = await editorPreviewFixture();
  await page.review();
  await page.save();
  await page.save();
  assert.equal(writes().length, 1);
  const readback = pageHarness(data.api, { id: 'rule-a' });
  await readback.load();
  assert.deepEqual(readback.data.draft.policy.subjects, [{ kind: 'assignments', ids: ['job-a'] }]);
});

test('核对人数与名单条数不符时，不能生成有效确认', async t => {
  t.mock.method(require('../../miniprogram/utils/appToast'), 'showModal', async () => ({}));
  const { page, writes } = await editorPreviewFixture(async (input, data) => {
    const result = await data.api(input);
    if (input.name === 'previewAuthorizationRule') result.impact.roleCount = 2;
    return result;
  });
  await page.review();
  await page.save();
  assert.equal(writes().length, 0);
  assert.equal(page.data.preview, null);
  assert.ok(page.data.notice);
});

test('核对 501 个工作角色分批展示到末行，确认仍提交全部原岗位', async t => {
  const count = 501;
  const directory = Array.from({ length: count }, (_, index) => ({
    assignmentId: index ? 'job-' + index : 'job-a', personId: 'person-' + index, name: '成员' + index
  }));
  const { page, writes } = await editorPreviewFixture(async (input, data) => {
    if (input.name === 'getAuthorizationCandidates') data.directory.assignments = directory;
    const result = await data.api(input);
    if (input.name === 'previewAuthorizationRule') {
      const { describeRuleImpact } = require('../src/core/services/authorizationImpact');
      const policy = { ...input.data.policy, organizationId: 'org-a' };
      const catalog = require('../src/core/services/authorizationCatalog').CATALOG;
      const capabilities = Array.from(catalog.values()).filter(item => item.scopes.includes('organization')
        && !item.businessOnly && !item.systemControlled && !item.governance && !item.allocationCapability).slice(0, 64).map(item => item.key);
      const before = { ...policy, scopes: [{ kind: 'organization' }], capabilities };
      result.impact = describeRuleImpact(before, policy, data.directory, 'org-a');
    }
    return result;
  });
  page.openPersonnel({ currentTarget: { dataset: { kind: 'assignments' } } });
  page.confirmPersonnel({ detail: { keys: directory.map(row => row.assignmentId) } });
  const set = page.setData.bind(page);
  let largest = 0;
  page.setData = (patch, callback) => {
    largest = Math.max(largest, Buffer.byteLength(JSON.stringify(patch)));
    set(patch);
    if (callback) callback();
  };
  await page.review();
  t.diagnostic('最大一次 setData ' + largest + ' 字节');
  assert.ok(largest < 1024 * 1024);
  assert.equal(page.data.impactRows.length, 20);
  const seen = page.data.impactRows.map(row => row.key);
  for (let index = 1; index < 26; index++) {
    page.changeImpactPage({ currentTarget: { dataset: { direction: '1' } } });
    seen.push(...page.data.impactRows.map(row => row.key));
  }
  assert.equal(new Set(seen).size, count);
  assert.equal(page.data.impactRows[0].name, '成员500');
  await page.save();
  assert.equal(writes().length, 1);
  assert.equal(writes()[0].data.policy.subjects[0].ids.length, count);
});

test('授权确认超时后提示先核对结果，不能重复提交旧的确认', async t => {
  const feedback = require('../../miniprogram/locales/zh-CN/requestFeedback');
  const modal = t.mock.method(require('../../miniprogram/utils/appToast'), 'showModal', async () => ({}));
  let submits = 0;
  const { page } = await editorPreviewFixture(async (input, data) => {
    if (input.name === 'saveAuthorizationRule') {
      submits++;
      throw Object.assign(new Error('timeout'), { timedOut: true });
    }
    return data.api(input);
  });
  await page.review();
  await page.save();
  await page.save();
  assert.equal(submits, 1);
  assert.equal(page.data.notice, feedback.writeResultUnknown);
  assert.equal(modal.mock.calls.at(-1).arguments[0].title, feedback.unknownTitle);
  assert.equal(page.data.preview, null);
  assert.equal(page._previewRequest, null);
  assert.equal(page.data.busy, false);
  assert.equal(page.data.draft.name, '只查看本人借用');
});

test('修改权限配置后拒绝沿用不同版本的预览，请求未发出', async t => {
  t.mock.method(require('../../miniprogram/utils/appToast'), 'showModal', async () => ({}));
  const { page, writes } = await editorPreviewFixture(async (input, data) => {
    const result = await data.api(input);
    if (input.name === 'previewAuthorizationRule') result.revision = 2;
    return result;
  });
  await page.review();
  await page.save();
  assert.equal(writes().length, 0);
  assert.equal(page.data.preview, null);
  assert.equal(page.data.notice, copy.conflict);
});

test('核对时输入框失焦迟到，不能改变正在确认的权限名称', async () => {
  const { page, writes } = await editorPreviewFixture();
  await page.review();
  const reviewed = page.data.draft.name;
  page.nameInput({ detail: { value: '其他权限名称' } });
  assert.equal(page.data.draft.name, reviewed);
  await page.save();
  assert.equal(writes()[0].data.name, reviewed);
});

test('未选择分配资格时显示确认提示且不发请求', async t => {
  const modal = t.mock.method(require('../../miniprogram/utils/appToast'), 'showModal', async () => ({}));
  const { page, data } = await editorPreviewFixture();
  page.setData({ formAvailable: false });
  await page.review();
  assert.equal(modal.mock.callCount(), 1);
  assert.equal(modal.mock.calls[0].arguments[0].content, copy.chooseDelegation);
  assert.equal(data.calls.some(input => input.name === 'previewAuthorizationRule'), false);
});

test('权限编辑的翻页、核对、修改和保存遇到换岗只各提示一次，不发旧请求', async t => {
  const feedback = require('../../miniprogram/locales/zh-CN/requestFeedback');
  const modal = t.mock.method(require('../../miniprogram/utils/appToast'), 'showModal', async () => ({}));
  for (const action of ['changeImpactPage', 'review', 'revise', 'save']) {
    let current = true;
    const session = { beginRequest: () => ({}), isRequestCurrent: () => current, invalidateRequests() {} };
    const { page, data } = await editorPreviewFixture(null, session);
    if (action !== 'review') await page.review();
    const requests = data.calls.length;
    const count = modal.mock.callCount();
    current = false;
    await page[action]({ currentTarget: { dataset: { direction: '1' } } });
    assert.equal(modal.mock.callCount(), count + 1, action);
    assert.equal(modal.mock.calls.at(-1).arguments[0].content, feedback.roleUnavailable, action);
    assert.equal(data.calls.length, requests, action);
    assert.equal(page.data.ready, false, action);
  }
});

test('预览失效的确认显示重新核对提示，隐藏页面和正在执行的操作不重复提示', async t => {
  const modal = t.mock.method(require('../../miniprogram/utils/appToast'), 'showModal', async () => ({}));
  const { page, writes } = await editorPreviewFixture();
  await page.review();
  await page.revise();
  await page.save();
  assert.equal(modal.mock.callCount(), 1);
  assert.equal(modal.mock.calls[0].arguments[0].content, copy.conflict);
  page.setData({ busy: true });
  await page.review();
  page.onHide();
  await page.save();
  assert.equal(modal.mock.callCount(), 1);
  assert.equal(writes().length, 0);
});

test('授权编辑可逐项移除已失效的部门和组，取消或切换授权后不再提交旧确认', async t => {
  const file = path.join(__dirname, '../../miniprogram/subpackages/org/components/authorization-dimensions/authorization-dimensions.js');
  let definition;
  vm.runInNewContext(fs.readFileSync(file, 'utf8'), { Component(value) { definition = value; }, require: createRequire(file) }, { filename: file });
  const directory = { dimensions: {
    natureId: [{ id: 'n', name: 'Staff' }], departmentId: [{ id: 'a', name: 'A' }, { id: 'b', name: 'B' }],
    workGroupId: [{ id: 'g1', name: 'Planning', departmentId: 'a' }, { id: 'g2', name: 'Planning', departmentId: 'b' }]
  } };
  const value = { natureId: ['n'], departmentId: ['a', 'old'], workGroupId: ['gone', 'g2'] };
  const component = { ...definition.methods, data: {}, properties: { value, directory },
    setData(patch) { Object.assign(this.data, patch); },
    triggerEvent(type, detail) { assert.equal(type, 'change'); this.properties.value = detail.value; this.refresh(); } };
  component.refresh();
  const options = key => component.data.groups.find(row => row.key === key).items;
  const choose = (key, id) => component.choose({ currentTarget: { dataset: { key, id } } });
  const group = id => choose('workGroupId', id);
  assert.equal(options('departmentId').find(row => row.id === 'old').name, copy.unavailableReference);
  assert.equal(options('workGroupId').find(row => row.id === 'g2').departmentName, 'B');
  assert.equal(options('workGroupId').find(row => row.id === 'gone').name, copy.unavailableReference);
  await group('gone');
  assert.ok(!options('workGroupId').some(row => row.id === 'gone'));
  let confirm = false;
  const modal = t.mock.method(require('../../miniprogram/utils/appToast'), 'showModal', async () => ({ confirm }));
  await group('g2');
  assert.equal(modal.mock.calls[0].arguments[0].content, copy.dimensionLabel(copy.workGroup, copy.noLimit));
  assert.deepEqual(Array.from(component.properties.value.workGroupId), ['g2']);
  confirm = true;
  const pending = group('g2');
  component.properties.directory = { ...directory };
  await pending;
  assert.deepEqual(Array.from(component.properties.value.workGroupId), ['g2']);
  component.properties.disabled = true;
  await group('g2');
  assert.equal(modal.mock.callCount(), 2);
  component.properties.disabled = false;
  await group('g2');
  assert.equal(component.properties.value.workGroupId, undefined);
  assert.deepEqual(Array.from(options('workGroupId'), item => item.id), ['g1']);
  await choose('departmentId', 'old');
  assert.deepEqual(Array.from(component.properties.value.departmentId), ['a']);
  assert.ok(!options('departmentId').some(row => row.id === 'old'));
});

test('授权编辑两组同名条件分别缩小部门范围，移除第一条仅保存最后一条并回读', async t => {
  const { data, page, scopes, add, remove, choose } = await scopeEditorFixture();
  for (const item of data.directory.dimensions.departmentId) item.name = 'Department';
  let confirm = false;
  t.mock.method(require('../../miniprogram/utils/appToast'), 'showModal', async () => ({ confirm }));
  add(); add();
  await page.review();
  assert.equal(data.calls.some(item => item.name === 'previewAuthorizationRule'), false);
  for (const index of [0, 1]) {
    await choose(index, 'natureId', 'n');
    await choose(index, 'departmentId', 'd');
    if (index) await choose(index, 'departmentId', 'e');
    await choose(index, 'workGroupId', 'd1');
    if (index) await choose(index, 'workGroupId', 'e1');
  }
  const before = scopes();
  await choose(1, 'departmentId', 'd');
  assert.deepEqual(scopes(), before);
  confirm = true;
  await choose(1, 'departmentId', 'd');
  assert.deepEqual(scopes()[0], before[0]);
  remove(0);
  await page.review(); await page.save();
  const again = pageHarness(data.api, { id: 'rule-a' });
  await again.load();
  assert.deepEqual(again.data.draft.policy.scopes, [
    { kind: 'assignmentScope', dimensions: { natureId: ['n'], departmentId: ['e'], workGroupId: ['e1'] } }
  ]);
});

test('授权分配和查询以同一岗位的标签呈现，保留历史和自定义原文且不改变查询对象', async () => {
  const { state, directory, api } = fixture();
  Object.assign(directory.assignments[0], { natureName: '在职', identityCategoryName: '职委', workGroupName: '调研 · 联络组' });
  state.rules.push({ id: 'rule-a', name: '权限', policy: { subjects: [{ kind: 'assignments', ids: ['job-a', 'missing'] },
    { kind: 'adminGrants', ids: ['grant-a'] }], scopes: [{ kind: 'self' }], capabilities: ['venue.bookings.read'] } });
  const inspections = [];
  const page = pageHarness(async input => {
    if (input.name !== 'getEffectiveAuthorization') return api(input);
    inspections.push(JSON.parse(JSON.stringify(input.data)));
    return { status: 'success', capabilities: [] };
  }, {}, 'authorization');
  await page.load();
  page.search({ detail: { value: '联络组' } });
  const [known, missing, historical] = page.data.allocations[0].recipientRows;
  const expected = [['nature', '在职'], ['department', '部门甲'], ['workGroup', '调研 · 联络组'], ['identity', '职委']];
  const tags = rows => Array.from(rows, tag => [tag.kind, tag.text]);
  assert.deepEqual(tags(known.tags), expected);
  assert.equal(missing.name, copy.allocation.unknownRecipient);
  assert.equal(historical.detail, copy.allocation.unknownRecipient);
  assert.equal(historical.tags, undefined);
  const open = role => page.openInspection({ currentTarget: { dataset: { role } } });
  const choose = id => page.confirmInspection({ detail: { keys: [id] } });
  await open('user');
  await choose('job-a');
  assert.equal(page.data.inspectionLabel, known.name);
  assert.deepEqual(tags(page.data.inspectionTags), expected);
  await page.inspect({ type: 'tap' });
  assert.deepEqual(tags(page.data.inspectionTags), expected);
  assert.deepEqual(inspections.at(-1), { role: 'user', subjectId: 'job-a' });
  await open('admin');
  await choose('grant-a');
  assert.equal(page.data.inspectionLabel, '管理员甲 · ' + copy.adminGrants);
  assert.equal(page.data.inspectionTags.length, 0);
  assert.deepEqual(inspections.at(-1), { role: 'admin', subjectId: 'grant-a' });
  await open('user');
  page.data.pickerOptions[0] = { assignmentId: 'job-a', name: '成员甲', assignmentLabel: '自定义 · 岗位' };
  await choose('job-a');
  assert.equal(page.data.inspectionLabel, '成员甲 · 自定义 · 岗位');
  assert.equal(page.data.inspectionTags.length, 0);
  await open('user');
  await choose('job-a');
  await page.ownInspection();
  assert.equal(page.data.inspectionLabel, copy.ownRole);
  assert.equal(page.data.inspectionTags.length, 0);
});

test('权限角色区分没有搜索结果、未选权限和已失效的权限', async () => {
  const { state, api } = fixture();
  state.schemes.push({ id: 'r1', name: '场地管理', publishedVersion: 1, publishedCapabilities: ['retired'], capabilities: [] });
  const page = pageHarness(api, { tab: 'schemes' }, 'authorization');
  await page.load();
  page.search({ detail: { value: '联系人' } });
  assert.equal(page.data.schemes.length, 0);
  assert.equal(page.data.emptySchemesText, require('../../shared/locales/zh-CN/home').text.noMatchingResults);
  page.search({ detail: { value: '场地' } });
  assert.equal(page.data.schemes.length, 1);
  page.toggleDetails({ currentTarget: { dataset: { id: 'draft:r1' } } });
  page.toggleDetails({ currentTarget: { dataset: { id: 'published:r1' } } });
  assert.equal(page.data.schemePermissions['draft:r1'].emptyText, copy.unified.permissionNoSelected);
  assert.equal(page.data.schemePermissions['published:r1'].emptyText, copy.unavailableReference);
  state.schemes = [];
  await page.load();
  assert.equal(page.data.emptySchemesText, copy.noSchemes);
});

test('授权预览的岗位标签仅来自本次核对结果，管理员与缺失岗位不套用其他人的岗位', async () => {
  const { page, writes } = await editorPreviewFixture(async (input, data) => {
    const result = await data.api(input);
    if (input.name === 'previewAuthorizationRule') {
      const role = result.impact.roles[0];
      Object.assign(role, { natureName: '在职', departmentName: '部门乙', workGroupName: '工作 · 联络组', identityCategoryName: '学员' });
      result.impact.roles.push({ ...role, subjectId: 'grant-a', role: 'admin' }, { name: '成员乙', subjectId: 'job-b', role: 'user' });
      result.impact.peopleCount = result.impact.roleCount = 3;
    }
    return result;
  });
  await page.review();
  const [one, admin, missing] = page.data.impactRows;
  assert.deepEqual(Array.from(one.tags, item => item.text), ['在职', '部门乙', '工作 · 联络组', '学员']);
  assert.equal(one.key, 'user:job-a');
  assert.equal(admin.assignmentLabel, copy.adminGrants);
  assert.equal(admin.tags.length, 0);
  assert.equal(missing.tags.length, 0);
  assert.equal(writes().length, 0);
});

test('分配、查询与跨页影响预览沿用完整目录的职能组重名标记', async () => {
  const { state, directory, api } = fixture();
  const picker = require('../../shared/locales/zh-CN/personnelPicker');
  const named = picker.groupWithDepartment('联络组', '');
  const tags = items => items.find(item => item.kind === 'workGroup').text;
  Object.assign(directory.assignments[0], { workGroupName: '部门甲 · 联络组' });
  directory.assignments.push({ ...directory.assignments[0], assignmentId: 'job-b', name: '成员乙', workGroupName: '联络组' });
  state.rules.push(...directory.assignments.map(row => ({ id: 'rule-' + row.assignmentId, name: row.name,
    policy: { subjects: [{ kind: 'assignments', ids: [row.assignmentId] }], scopes: [{ kind: 'self' }], capabilities: ['venue.bookings.read'] } })));
  const page = pageHarness(async input => input.name === 'getEffectiveAuthorization'
    ? { status: 'success', capabilities: [] } : api(input), {}, 'authorization');
  await page.load();
  assert.equal(tags(page.data.allocations[1].recipientRows[0].tags), '联络组');
  page.search({ detail: { value: '成员甲' } });
  assert.equal(page.data.allocations.length, 1);
  assert.equal(tags(page.data.allocations[0].recipientRows[0].tags), named);
  await page.openInspection({ currentTarget: { dataset: { role: 'user' } } });
  await page.confirmInspection({ detail: { keys: ['job-a'] } });
  assert.equal(tags(page.data.inspectionTags), named);
  const result = await editorPreviewFixture(async (input, data) => {
    const reply = await data.api(input);
    if (input.name === 'previewAuthorizationRule') {
      reply.impact.roles = Array.from({ length: 21 }, (_, i) => ({ role: 'user', subjectId: 'job-' + i,
        name: '成员' + i, departmentName: '部门甲', workGroupName: i === 20 ? '联络组' : i ? '其他组' : '部门甲 · 联络组' }));
      reply.impact.peopleCount = reply.impact.roleCount = 21;
    }
    return reply;
  });
  await result.page.review();
  assert.equal(tags(result.page.data.impactRows[0].tags), named);
  assert.equal(tags(result.page.impactPageData(2).impactRows[0].tags), '联络组');
  assert.equal(result.writes().length, 0);
});
