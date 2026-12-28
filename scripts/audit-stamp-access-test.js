'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { admin, workbench } = require('./lib/adminWorkbenchFixture');
const audit = require(path.join(admin, 'modules/auditBehavior'));
const grant = require(path.join(admin, 'modules/stampGrantBehavior'));
const appToast = require('../miniprogram/utils/appToast');
const permissions = require('../miniprogram/utils/adminPermissions');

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
    if (name === 'listAuditFlowTemplates') return { status: 'success', templates: state.templates || [] };
    if (name === 'saveAuditFlowTemplate') {
      state.templates = [{ ...body, id: 'template' }];
      return { status: 'success', id: 'template' };
    }
    if (name === 'listAllAuditSubmissions') return { status: 'success', submissions: [{ id: 'application' }] };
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
  for (const withTemplates of [false, true]) {
    const state = fixture([]);
    const { page, calls } = state;
    state.mode = 'shadow';
    state.profile.permissions = { 'audit.stamps': true, 'audit.templates': withTemplates };
    await page.bootstrapPage();
    assert.equal(state.accessReads, 1);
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

test('只有新增模板权限时能使用候选并保存，获得读取权限后可再次查询已保存内容', async t => {
  const messages = [];
  t.mock.method(appToast, 'showToast', event => messages.push(event));
  const state = fixture(['audit.templates.create', 'audit.templateCandidates.read']);
  const { page, data, calls } = state;
  await page.bootstrapPage();
  assert.equal(data.auditTemplateDirectoryReady, true);
  data.auditTemplateForm = { ...data.auditTemplateForm, name: 'sample',
    steps: [{ name: 'step', actionType: 'sign', conditions: [{ conditionType: 'submitter' }] }] };
  await page.saveAuditFlowTemplate();
  assert.deepEqual(calls, ['getAuditTemplateEditorData', 'saveAuditFlowTemplate']);
  assert.equal(messages.at(-1).icon, 'success');
  state.capabilities = ['audit.templates.read'];
  await page.bootstrapPage();
  assert.equal(data.auditTemplateDirectoryReady, false);
  assert.equal(data.auditFlowTemplates[0].name, 'sample');
  assert.equal(data.auditFlowTemplates[0].steps[0].conditions[0].conditionType, 'submitter');
  assert.equal(calls.at(-1), 'listAuditFlowTemplates');
});

test('仅有删除权限不读取申请，撤回查看权限后迟到的详情不会重新出现', async () => {
  const state = fixture(['audit.submissions.delete']);
  const { page, data, calls } = state;
  await page.bootstrapPage();
  assert.deepEqual(calls, []);
  state.capabilities = ['audit.submissions.read'];
  await page.bootstrapPage();
  assert.deepEqual(calls, ['listAllAuditSubmissions']);
  assert.equal(data.auditSubmissions[0].id, 'application');
  let release;
  page.callCloud = (name, params) => {
    assert.equal(name, 'getAuditProgress');
    assert.equal(params.submissionId, 'application');
    return new Promise(resolve => { release = resolve; });
  };
  const pending = page.viewAuditProgress({ currentTarget: { dataset: { id: 'application' } } });
  state.capabilities = ['audit.submissions.delete'];
  await page.bootstrapPage();
  release({ status: 'success', submission: { status: 'pending' }, steps: [], events: [] });
  await pending;
  assert.equal(data.auditSubmissions.length, 0);
  assert.equal(data.auditSubmissionDetailVisible, false);
  assert.equal(data.auditSubmissionDetail, null);
});

test('印章列表收到明确拒绝后旧图、编辑对象与授权名单不再显示', async () => {
  const state = fixture([read, edit, candidates]);
  const { page, data } = state;
  state.rows = [{ id: 'old', name: 'sample', imageData, assignedPeople: [] }];
  await page.bootstrapPage();
  const event = { currentTarget: { dataset: { id: 'old' } } };
  page.editStamp(event);
  page.openStampGrants(event);
  await tick();
  assert.equal(data.stampGrantVisible, true);
  page.callCloud = async () => { throw Object.assign(new Error('forbidden'), { statusCode: 403 }); };
  await page.loadStamps();
  assert.ok(data.stampLoadError);
  assert.equal(data.stamps.length, 0);
  assert.equal(data.stampGrantVisible, false);
  assert.equal(data.stampGrantOptions.length, 0);
  assert.equal(data.stampImagePreview, '');
  assert.equal(page._stampImageData, '');
});
