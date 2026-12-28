'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { createRequire } = require('node:module');

const route = 'miniprogram/subpackages/org/pages/authorizationChanges/authorizationChanges';
const source = path.resolve(route);
const req = createRequire(path.resolve(route + '.js'));
const copy = req('../../../../locales/zh-CN/authorization');
const feedback = req('../../../../locales/zh-CN/requestFeedback');
const data = value => JSON.parse(JSON.stringify(value));
const restore = (page, version) => page.previewVersion({ currentTarget: { dataset: { version } } });
const longName = 'A'.repeat(80);
const policy = {
  enabled: true, effect: 'deny', capabilities: ['venue.bookings.read'], fields: ['name'],
  startsAt: '2026-01-02T03:04:00.000Z', endsAt: '2026-01-03T03:04:00.000Z',
  subjects: [{ kind: 'assignmentScope', dimensions: { workGroupId: ['g1', 'g2'] } }],
  scopes: [{ kind: 'assignmentScope', dimensions: { workGroupId: ['g2'] } }]
};
const rules = ['r1', 'r2'].map((id, index) => ({ id, name: longName.slice(1) + index, policy, version: index + 1 }));
const delegation = { id: 'd1', name: 'D', version: 3, enabled: false, envelope: policy,
  subjects: [{ kind: 'assignments', ids: ['job'] }] };
const preview = { status: 'success', rules: [], roles: [], schemeId: 's1', revision: 8,
  peopleCount: 0, roleCount: 0, capabilities: policy.capabilities };
function pageFixture(options = { kind: 'publish', id: 's1' }) {
  const requests = [], dialogs = [], navigations = [];
  const replies = {
    getAuthorizationManagement: { status: 'success', canManage: true, canManageDelegations: true,
      revision: 8, catalog: [], rules, delegations: [delegation], schemes: [{ id: 's1', version: 9, name: longName }] },
    getAuthorizationCandidates: { status: 'success', assignments: [{ assignmentId: 'job', name: 'N', departmentName: 'Dept' }],
      dimensions: { workGroupId: ['g1', 'g2'].map((id, index) => ({ id, name: 'Group', departmentName: longName.slice(1) + index })) } },
    previewAuthorizationScheme: preview,
    getAuthorizationSchemeVersions: { status: 'success', versions: [1, 2].map(version => ({ version, capabilities: policy.capabilities })) },
    previewAuthorizationRuleDeletion: { status: 'success', revision: 8, peopleCount: 0, roleCount: 0,
      rules: rules.map(rule => ({ id: rule.id, name: rule.name, impact: { before: policy, roles: [] } })) },
    previewAuthorizationDelegationDeletion: { status: 'success', revision: 8, delegation, impact: { peopleCount: 0, roleCount: 0, roles: [] } },
    publishAuthorizationScheme: { status: 'success', publishedVersion: 3 },
    deleteAuthorizationRules: { status: 'success' },
    deleteAuthorizationDelegation: { status: 'success' }
  };
  let page, definition, epoch = 0;
  const dialog = options => { dialogs.push(options); };
  vm.runInNewContext(fs.readFileSync(source + '.js', 'utf8'), {
    Page(d) { definition = d; }, wx: { pageScrollTo() {}, navigateBack() { navigations.push('back'); } },
    require(key) {
      if (key.endsWith('/utils/api')) return {
        async callFunction(input) {
          requests.push(data(input));
          assert.ok(Object.hasOwn(replies, input.name));
          const reply = replies[input.name];
          return typeof reply === 'function' ? reply(input.data) : data(reply);
        },
        createLocalError: message => new Error(message),
        createResultError: (result, fallback) => Object.assign(new Error(fallback), { code: result.code || result.status }),
        getErrorText: (error, fallback) => error.message || fallback, showShortToast() {}
      };
      if (key.endsWith('/utils/appToast')) return { showModal: dialog };
      if (key.endsWith('/utils/actionFeedback')) return reason => dialog({ reason });
      if (key.endsWith('/utils/navigationBarMetrics')) return { getNavigationBarMetrics: () => ({ totalHeight: 88 }) };
      if (key.endsWith('/utils/trustedNavigation')) return { reLaunchTrustedRoute: url => navigations.push(url) };
      if (key.endsWith('/utils/orgSession')) return { beginRequest: () => epoch,
        invalidateRequests() { epoch++; }, isRequestCurrent: (_, ticket) => ticket === epoch, isCurrent: () => true };
      if (key.endsWith('/utils/dateTime')) return { formatListTime: value => value && value.slice(0, 16).replace('T', ' ') };
      return req(key);
    }
  }, { filename: source + '.js' });
  page = Object.assign({}, definition, { data: data(definition.data), setData(patch) { Object.assign(this.data, patch); } });
  page.onLoad(options);
  page._active = true;
  return { page, replies, requests, dialogs, navigations, writes: () => requests.filter(entry => /^(publish|delete)/.test(entry.name)) };
}
test('恢复预览失败不允许提交上一次的版本', async () => {
  const { page, replies, writes, dialogs } = pageFixture();
  await page.load();
  await restore(page, 1);
  assert.equal(page.data.ready, true);
  replies.previewAuthorizationScheme = () => { throw { statusCode: 409, code: 'authorization_conflict', message: copy.conflict }; };
  await restore(page, 2);
  await page.confirm();
  assert.equal(writes().length, 0);
  assert.equal(page.data.ready, false);
  assert.equal(page.data.cards.length, 0);
  assert.equal(page.data.restoreVersion, 0);
  assert.equal(dialogs.length, 1);
});
test('恢复只发送预览过的版本，成功返回前也不能重复提交', async () => {
  const { page, writes } = pageFixture();
  await page.load();
  await restore(page, 2);
  await page.confirm();
  await page.confirm();
  assert.deepEqual(writes(), [{ name: 'publishAuthorizationScheme',
    data: { id: 's1', version: 9, expectedRevision: 8, restoreVersion: 2, identityModel: 'unified' } }]);
});
test('写入结果不明时弹框提示先核对，阻止重发', async () => {
  const { page, replies, writes, dialogs } = pageFixture();
  await page.load();
  replies.publishAuthorizationScheme = () => { throw { timedOut: true }; };
  await page.confirm();
  await page.confirm();
  assert.equal(writes().length, 1);
  assert.equal(page.data.ready, false);
  assert.equal(dialogs.length, 1);
  assert.equal(dialogs[0].content, feedback.writeResultUnknown);
});
test('批量撤销接受上游编码参数，同名组不合并，保留两部门和时间及字段', async () => {
  const { page, writes } = pageFixture({ kind: 'delete', ids: encodeURIComponent(JSON.stringify(['r1', 'r2'])) });
  await page.load();
  assert.equal(page.data.ready, true);
  assert.equal(page.data.cards.length, 2);
  const before = page.data.cards[0].before;
  assert.deepEqual(data(before.subjects[0].lines.find(row => row.key === 'workGroupId').workGroups),
    ['g1', 'g2'].map((id, index) => ({ id, name: 'Group', departmentName: longName.slice(1) + index })));
  assert.equal(before.fieldLabels[0], copy.fieldLabels.name);
  assert.ok(before.startsAtText && before.endsAtText);
  await page.confirm();
  assert.deepEqual(writes()[0].data, { expectedRevision: 8, identityModel: 'unified',
    rules: [{ id: 'r1', version: 1 }, { id: 'r2', version: 2 }] });
});
test('批量预览少一项，不能提交全部撤销', async () => {
  const { page, replies, writes } = pageFixture({ kind: 'delete', ids: JSON.stringify(['r1', 'r2']) });
  replies.previewAuthorizationRuleDeletion.rules.pop();
  await page.load();
  await page.confirm();
  assert.equal(writes().length, 0);
});
test('撤销分配资格区分分配人和受权范围，取消后无写请求', async () => {
  const { page, writes } = pageFixture({ kind: 'deleteDelegation', id: delegation.id });
  await page.load();
  const before = page.data.cards[0].before;
  assert.equal(before.enabledText, copy.disabled);
  assert.match(before.delegates[0].lines[0].value, /Dept/);
  assert.equal(before.subjects[0].lines.some(row => row.workGroups && row.workGroups.length === 2), true);
  page.cancel();
  await page.confirm();
  assert.equal(writes().length, 0);
});
test('缺失对象和未知操作不可转为发布，没有刷新死循环', async () => {
  for (const input of [{}, { kind: 'oops', id: 's1' }, { kind: 'delete', ids: '%5B' }]) {
    const { page, requests, writes, dialogs } = pageFixture(input);
    await page.load();
    await page.confirm();
    assert.equal(requests.length, 0);
    assert.equal(writes().length, 0);
    assert.equal(dialogs.length, 1);
    assert.equal(page.data.missingTarget, true);
  }
});
test('刷新后失去管理权限不再保留历史版本或提交目标', async () => {
  const { page, replies, writes, dialogs } = pageFixture();
  await page.load();
  replies.getAuthorizationManagement.canManage = false;
  await page.load();
  await restore(page, 1);
  await page.confirm();
  assert.equal(writes().length, 0);
  assert.equal(page.data.versions.length, 0);
  assert.equal(page.data.targetName, '');
  assert.equal(dialogs.length, 1);
});
test('离页后丢弃历史预览回复与旧角色数据', async () => {
  const { page, replies, dialogs } = pageFixture();
  await page.load();
  let done;
  replies.previewAuthorizationScheme = () => new Promise(resolve => { done = resolve; });
  const pending = restore(page, 2);
  page.onHide();
  done(preview);
  await pending;
  assert.equal(page.data.ready, false);
  assert.equal(page.data.targetName, '');
  assert.equal(page.data.impactText, '');
  assert.equal(dialogs.length, 0);
});
test('权限变化后刷新，按服务端新版本重新预览并提交', async () => {
  const { page, replies, writes, dialogs } = pageFixture();
  await page.load();
  replies.publishAuthorizationScheme = () => { throw { statusCode: 409, code: 'authorization_conflict', message: copy.conflict }; };
  await page.confirm();
  assert.equal(page.data.ready, false);
  assert.equal(page.data.versions.length, 0);
  assert.equal(dialogs[0].content, copy.conflict);
  replies.getAuthorizationManagement.revision = 11;
  replies.getAuthorizationManagement.schemes[0].version = 10;
  replies.previewAuthorizationScheme = { ...preview, revision: 11 };
  replies.publishAuthorizationScheme = { status: 'success' };
  await page.load();
  assert.equal(page.data.ready, true);
  assert.equal(page.data.restoreVersion, 0);
  await page.confirm();
  assert.deepEqual(writes()[1].data, { id: 's1', version: 10, expectedRevision: 11, identityModel: 'unified' });
});
test('预览表使用结构化岗位标签，两个部门的同名工作组和同名人员保持两行', async () => {
  const { page, replies } = pageFixture();
  replies.previewAuthorizationScheme = { ...preview, peopleCount: 2, roleCount: 2,
    rules: [{ id: 'r1', name: longName, before: policy, after: { ...policy, fields: null } }],
    roles: ['A', 'B'].map(departmentName => ({ ruleIds: ['r1'], name: longName, departmentName, workGroupName: 'Group',
      role: 'user', subjectId: departmentName + 'job' })) };
  await page.load();
  const card = page.data.cards[0];
  assert.equal(card.name.length, 80);
  assert.equal(card.roles.length, 2);
  assert.deepEqual(data(card.roles.map(item => item.positions[0].departmentName)), ['A', 'B']);
  assert.equal(card.after.fieldLabels[0], copy.allFields);
});
test('微信模板使用共用前后对照明细和独立部门标签', () => {
  const wxml = fs.readFileSync(source + '.wxml', 'utf8');
  for (const token of ['grant.subjects', 'grant.scopes', 'grant.delegates', 'grant.fieldLabels', 'grant.startsAtText',
    'grant.endsAtText', 'grant.allocationSubjects', 'grant: item.before', 'grant: item.after', 'restoreTitle', 'missingTarget']) {
    assert.ok(wxml.includes(token), token);
  }
  assert.ok(wxml.includes('is="authorizationLine"'));
  const lines = fs.readFileSync(path.resolve(route, '../../authorization/authorizationLine.wxml'), 'utf8');
  assert.ok(lines.includes('group.departmentName') && lines.includes('wx:key="id"'));
});
