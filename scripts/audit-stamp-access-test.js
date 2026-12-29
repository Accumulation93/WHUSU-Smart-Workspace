'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { admin, workbench } = require('./lib/adminWorkbenchFixture');
const audit = require(path.join(admin, 'modules/auditBehavior'));
const grant = require(path.join(admin, 'modules/stampGrantBehavior'));
const appToast = require('../miniprogram/utils/appToast');
const permissions = require('../miniprogram/utils/adminPermissions');
const feedback = require('../miniprogram/locales/zh-CN/requestFeedback');

const imageData = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=';
const read = 'audit.stamps.read';
const create = 'audit.stamps.create';
const edit = 'audit.stamps.update';
const candidates = 'audit.stampCandidates.read';
const tick = () => new Promise(resolve => setImmediate(resolve));
const tabEvent = { currentTarget: { dataset: { tab: 'auditStamps' } } };

function fixture(capabilities) {
  const state = workbench('audit', capabilities);
  const { page, data, calls } = state;
  state.rows = [];
  Object.assign(data, audit.data, grant.data, { loadingMap: {}, identityList: [] });
  Object.assign(page, audit.methods, grant.methods);
  page.setLoading = (name, value) => { data.loadingMap[name] = value; };
  page.callCloud = async (name, body) => {
    calls.push(name);
    if (name === 'listStamps') return { status: 'success', stamps: state.rows };
    if (name === 'saveStamp') {
      state.rows = [{ ...body, id: 'new', assignedPeople: [] }];
      return { status: 'success', id: 'new' };
    }
    if (name === 'listStampCandidates') return { status: 'success', candidates: [{ assignmentId: 'a' }] };
    if (name === 'listAuditFlowTemplates') return { status: 'success', templates: [] };
    if (name === 'getAuditTemplateEditorData') return { status: 'success', data: { identities: [{ id: 'i' }] } };
    throw new Error(name);
  };
  return state;
}

test('印章页首屏及切回只读印章，不另取身份和人员目录', async () => {
  const { page, data, calls } = fixture([read]);
  await page.bootstrapPage();
  assert.equal(data.activeTab, 'auditStamps');
  assert.deepEqual(calls, ['listStamps']);
  page.switchTab(tabEvent);
  await tick();
  assert.deepEqual(calls, ['listStamps', 'listStamps']);
});

test('旧权限只有印章时跳过模板依赖，另有模板时保留原目录', async t => {
  t.mock.method(permissions, 'refreshMyPermissions', async () => null);
  let tabs = ['auditStamps'];
  t.mock.method(permissions, 'filterTabs', () => tabs);
  for (const withTemplates of [false, true]) {
    if (withTemplates) tabs = ['auditTemplates', 'auditStamps'];
    const { page, calls } = fixture([]);
    await page.bootstrapPage({ mode: 'shadow' });
    assert.deepEqual(calls, withTemplates ? ['loadDepartmentList', 'loadIdentityList', 'loadHrList',
      'loadWorkGroupList', 'listAuditFlowTemplates', 'listStamps'] : ['listStamps']);
  }
});

test('模板编辑使用有权候选，切到印章不再补取人事目录', async () => {
  const { page, data, calls } = fixture([read, 'audit.templates.read', 'audit.templates.update', 'audit.templateCandidates.read']);
  await page.bootstrapPage();
  assert.deepEqual(calls, ['listAuditFlowTemplates', 'getAuditTemplateEditorData', 'listStamps']);
  assert.equal(data.identityList[0].id, 'i');
  page.switchTab(tabEvent);
  await tick();
  assert.equal(calls.at(-1), 'listStamps');
  assert.equal(calls.length, 4);
});

test('仅可创建时能保存印章，不读目录或打开授权，具备完整权限才自动打开', async t => {
  const messages = [];
  t.mock.method(appToast, 'showToast', event => messages.push(event));
  for (const keys of [[create], [read, create], [read, create, edit], [read, create, edit, candidates]]) {
    const state = fixture(keys);
    const { page, data, calls } = state;
    const open = t.mock.method(page, 'openStampGrants');
    await page.bootstrapPage();
    page.switchTab(tabEvent);
    await tick();
    const readable = keys.includes(read);
    assert.deepEqual(calls, readable ? ['listStamps', 'listStamps'] : []);
    calls.length = 0;
    data.stampForm = { id: '', name: 'sample' };
    page._stampImageData = imageData;
    await page.saveStamp();
    await tick();
    assert.equal(state.rows[0].imageData, imageData);
    assert.equal(state.rows[0].name, 'sample');
    assert.equal(data.stampForm.name, '');
    if (readable) assert.equal(data.stamps[0].id, 'new');
    else assert.equal(messages.at(-1).icon, 'success');
    const canGrant = keys.includes(candidates);
    assert.equal(open.mock.callCount(), canGrant ? 1 : 0);
    assert.equal(data.stampGrantVisible, canGrant);
    assert.deepEqual(calls, ['saveStamp', ...(readable ? ['listStamps'] : []), ...(canGrant ? ['listStampCandidates'] : [])]);
  }
});

test('同一页签撤回读取后清除原印章和授权名单，迟到的目录不能恢复旧数据', async () => {
  const state = fixture([read, edit, create, candidates]);
  const { page, data } = state;
  state.rows = [{ id: 'old', name: 'sample', imageData, assignedPeople: [] }];
  await page.bootstrapPage();
  page.editStamp({ currentTarget: { dataset: { id: 'old' } } });
  page.openStampGrants({ currentTarget: { dataset: { id: 'old' } } });
  await tick();
  assert.equal(data.stampGrantOptions.length, 1);
  let release;
  page.callCloud = () => new Promise(resolve => { release = resolve; });
  const pending = page.loadStamps();
  state.capabilities = [create];
  await page.bootstrapPage();
  release({ status: 'success', stamps: state.rows });
  await pending;
  assert.equal(data.stamps.length, 0);
  assert.equal(data.stampGrantVisible, false);
  assert.equal(data.stampGrantOptions.length, 0);
  assert.equal(data.stampForm.id, '');
  assert.equal(page._stampImageData, '');
  assert.equal(data.actionCapabilities[read], undefined);
});

test('权限撤回后只在主动重试或切换筛选时提示，清空无权目录并保留原筛选', async t => {
  const { page, data, calls } = fixture([]);
  const messages = [];
  t.mock.method(appToast, 'showModal', options => messages.push(options));
  Object.assign(data, {
    authorizationEnforced: true, actionCapabilities: {},
    stamps: [{ id: 'old' }], stampForm: { id: 'old' }, stampGrantVisible: true,
    stampGrantOptions: [{ id: 'old' }], auditSubmissions: [{ id: 'old' }],
    auditSubmissionDetail: { id: 'old' }, auditSubmissionDetailVisible: true,
    auditSubmissionFilters: { status: 'draft' }
  });
  await page.loadStamps({ type: 'tap' });
  assert.deepEqual(data.stamps, []);
  assert.equal(data.stampGrantVisible, false);
  assert.deepEqual(data.stampGrantOptions, []);
  assert.equal(data.stampForm.id, '');
  await page.onAuditSubmissionStatusFilter({ detail: { value: 2 } });
  assert.deepEqual(data.auditSubmissions, []);
  assert.equal(data.auditSubmissionDetail, null);
  assert.equal(data.auditSubmissionDetailVisible, false);
  assert.equal(data.auditSubmissionFilters.status, 'draft');
  await page.loadAuditSubmissions();
  await page.loadStamps();
  assert.deepEqual(calls, []);
  assert.deepEqual(messages.map(m => m.content), [feedback.forbidden, feedback.forbidden]);
  await page.loadStamps(data.stampCopy.saved);
  assert.equal(messages[2].title, data.stampCopy.saved);
  assert.equal(messages[2].content, feedback.forbidden);
});

test('切换审核申请状态只接受当前成功结果，迟到结果与后台请求不会重复提示', async t => {
  const { page, data } = fixture([]);
  const messages = [];
  t.mock.method(appToast, 'showModal', options => messages.push(options.content));
  Object.assign(data, { hasPermission: true, authorizationEnforced: true, actionCapabilities: { 'audit.submissions.read': true },
    auditSubmissionFilters: { status: 'draft' } });
  const requests = [];
  page.callCloud = (name, body) => new Promise(resolve => requests.push({ name, body, resolve }));
  const select = value => page.onAuditSubmissionStatusFilter({ detail: { value } });
  const older = select(2);
  const newer = select(0);
  assert.deepEqual(requests.map(r => r.body.status), ['pending', '']);
  requests[1].resolve({ status: 'success', submissions: [{ id: 'new' }] });
  await newer;
  requests[0].resolve({ status: 'forbidden' });
  await older;
  assert.equal(data.auditSubmissionFilters.status, '');
  assert.equal(data.auditSubmissions[0].id, 'new');
  assert.deepEqual(messages, []);
  const denied = select(3);
  requests[2].resolve({ status: 'forbidden' });
  await denied;
  assert.equal(data.auditSubmissionFilters.status, '');
  assert.deepEqual(data.auditSubmissions, []);
  assert.deepEqual(messages, [feedback.forbidden]);
});
