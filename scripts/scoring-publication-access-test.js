'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

// 模拟微信网络并记录提示，页面、请求状态码处理、工作角色与请求有效期判断都用真实实现。
let definition;
global.Page = page => { definition = page; };
global.wx = { getStorageSync() {}, setStorageSync() {} };
const home = path.resolve(__dirname, '../miniprogram/subpackages/workspace/pages/home/home');
require(home);
const flush = () => new Promise(resolve => setImmediate(resolve));
const results = name => ({ status: 'success', results: name ? [{ name, finalScore: 95 }] : [] });

function fixture(canViewResults, options) {
  const session = { role: 'user', orgId: 'org', orgName: 'Org', contextId: 'first', token: 'test',
    authState: { context: { role: 'user' }, profile: { name: 'A' } } };
  global.getApp = () => ({ globalData: { __authSessionSnapshot: session } });
  const activity = { id: 'a', isCurrent: true, canViewResults, canViewMeritList: false };
  const publications = [];
  const notices = [];
  const titles = [];
  const feedback = require('../miniprogram/utils/appToast');
  feedback.showToast = ({ title }) => { notices.push(title); };
  feedback.showModal = ({ title, content }) => { titles.push(title); notices.push(content); };
  const state = { targets: { status: 'success', targets: [{ id: '1', targetKind: 'object' }] } };
  global.wx.request = options => {
    const name = options.url.split('/').pop();
    const reply = (data, statusCode = 200) => options.success({ data, statusCode });
    if (name === 'getCurrentAuthorizationAccess') return reply({
      status: 'success', mode: 'enforced', organizationId: session.orgId, contextId: session.contextId,
      role: 'user', capabilities: [], grantedCapabilities: []
    });
    if (name === 'contexts') return reply({ status: 'error' });
    if (name === 'listObjectiveScoreItems') return reply({ status: 'success', activities: [], items: [] });
    if (name === 'listAccessibleScoreActivities') {
      const complete = () => reply({ status: 'success', list: [{ ...activity }, { id: 'b' }] });
      if (state.pauseDirectory) state.completeDirectory = complete;
      else complete();
      return;
    }
    if (name === 'getRateTargets') return reply(state.targets, state.targetsStatus);
    if (name === 'getPublicMeritList') return reply(state.merit || { status: 'not_published' }, state.meritStatus);
    if (name === 'getPublicResults') return publications.push({ reply, activityId: options.data.activityId });
    assert.fail(name);
  };
  const page = { ...definition, data: JSON.parse(JSON.stringify(definition.data)),
    setData(patch, done) { Object.assign(this.data, patch); if (done) done(); } };
  const resume = async () => { page.onHide(); page.onShow(); await flush(); };
  if (options) page.onLoad(options);
  else page.onLoad({ subApp: 'scoring' });
  page.onShow();
  return { page, publications, session, activity, state, resume, notices, titles };
}

function openNotification() {
  const { EventEmitter } = require('node:events');
  const { whenOpened } = require('../miniprogram/utils/notificationNavigationReceipt');
  const targetUrl = '/subpackages/workspace/pages/home/home?subApp=scoring&activityId=b&tab=results';
  const opened = fixture(false, Object.fromEntries(new URLSearchParams(targetUrl.split('?')[1])));
  const eventChannel = new EventEmitter();
  const reads = [];
  opened.page.getOpenerEventChannel = () => eventChannel;
  whenOpened({ id: 'notice', targetUrl, contextId: 'first', organizationId: 'org' }, { eventChannel }, item => reads.push(item.id));
  return { ...opened, reads };
}

test('从通知进入非当前活动，公示加载失败后可以重试，实际显示后才确认一次已读', async () => {
  const { page, publications, reads } = openNotification();
  await flush();
  assert.equal(publications[0].activityId, 'b');
  assert.notEqual(page.data.activeTab, 'results');
  assert.deepEqual(reads, []);
  publications[0].reply({ status: 'error' }, 500);
  await flush();
  assert.deepEqual(reads, []);
  page.retryWorkspaceAccess();
  assert.equal(publications[1].activityId, 'b');
  publications[1].reply(results('B'));
  await flush();
  assert.equal(page.data.activeTab, 'results');
  assert.equal(page.data.filteredResults[0].name, 'B');
  assert.deepEqual(reads, ['notice']);
  page.onScoringActivityChange({ detail: { activityId: 'a' } });
  await flush();
  assert.equal(publications[2].activityId, 'a');
  assert.deepEqual(page.data.filteredResults, []);
  publications[2].reply({ status: 'not_published' });
  await flush();
  assert.equal(page.data.activeTab, 'scoring');
  assert.deepEqual(reads, ['notice']);
  page.onHide();
  const normal = fixture(false);
  await flush();
  assert.equal(normal.publications[0].activityId, 'a');
  normal.page.onHide();
});

test('通知目的活动已撤下、撤权、换岗或续页中失效时，不保留名单，不提前标为已读', async () => {
  const { noViewPermission, notPublished } = require('../shared/locales/zh-CN/scoringPublication');
  for (const reason of ['no_permission', 'not_published', 'revoked', 'role']) {
    const { page, publications, reads, notices, session } = openNotification();
    await flush();
    if (reason === 'revoked') {
      publications[0].reply({ ...results('B'), page: { next: 'cursor', total: 2 } });
      await flush();
      assert.deepEqual(reads, []);
      publications[1].reply({ status: 'forbidden' }, 403);
    } else if (reason === 'role') {
      page.onHide();
      session.contextId = 'other';
      page.onShow();
      await flush();
      assert.equal(publications[1].activityId, 'a');
      publications[0].reply(results('B'));
      publications[1].reply({ status: 'not_published' });
    } else publications[0].reply({ status: reason });
    await flush();
    assert.deepEqual(notices, reason === 'role' ? [] : [reason === 'not_published' ? notPublished : noViewPermission]);
    assert.notEqual(page.data.activeTab, 'results');
    assert.deepEqual(page.data.filteredResults, []);
    assert.deepEqual(reads, []);
    page.onHide();
  }
});

test('返回同一活动时复核新增的查看权，目录本身不能授予查看权', async () => {
  const { page, activity, publications, resume } = fixture(false);
  await flush();
  publications[0].reply({ status: 'no_permission' });
  await flush();
  assert.equal(page.data.activeTab, 'scoring');
  assert.equal(page.data.hasViewPerm, false);
  activity.canViewResults = true;
  await resume();
  assert.equal(publications.length, 2);
  assert.equal(page.data.hasViewPerm, false);
  publications[1].reply(results('A'));
  await flush();
  assert.equal(page.data.hasViewPerm, true);
  assert.ok(page.data.userTabs.some(tab => tab.key === 'results'));
  await resume();
  assert.equal(publications.length, 2, '没有变更时，评分页返回不重算公示');
});

test('目录撤权时立即清除旧名单，复核失败不恢复旧权限，重试仍以公示接口为准', async () => {
  const { page, activity, publications, resume } = fixture(true);
  await flush();
  publications[0].reply(results('A'));
  await flush();
  assert.equal(page.data.publicationMemberCount, 1);
  activity.canViewResults = false;
  await resume();
  assert.equal(page.data.hasViewPerm, false);
  assert.equal(page._publicationRows, null);
  assert.deepEqual(page.data.filteredResults, []);
  assert.equal(publications.length, 2);
  publications[1].reply({ status: 'error' }, 500);
  await flush();
  assert.equal(page.data.publicationResultsFailed, true);
  assert.equal(page.data.hasViewPerm, false);
  page.retryWorkspaceAccess();
  publications[2].reply({ status: 'forbidden' }, 403);
  await flush();
  assert.equal(page.data.publicationResultsFailed, false);
  assert.equal(page.data.hasViewPerm, false);
  assert.equal(page.data.hasPublication, false);
});

test('同一活动复核中断后从评分页回来仍重新核对，前次迟到的拒绝不覆盖成功', async () => {
  const { page, publications, resume } = fixture(true);
  await flush();
  publications[0].reply(results('A'));
  await flush();
  const pending = page.checkPublication();
  await resume();
  assert.equal(publications.length, 3);
  publications[2].reply(results('B'));
  publications[1].reply({ status: 'forbidden' }, 403);
  await pending;
  await flush();
  assert.equal(page.data.hasViewPerm, true);
  assert.equal(page.data.filteredResults[0].name, 'B');
});

test('换活动和换岗后，旧请求的成功与拒绝都不影响当前结果', async () => {
  const { page, publications, session } = fixture(true);
  await flush();
  page.onScoringActivityChange({ detail: { activityId: 'b' } });
  await flush();
  assert.equal(publications[1].activityId, 'b');
  publications[1].reply(results('B'));
  publications[0].reply({ status: 'forbidden' }, 403);
  await flush();
  assert.equal(page.data.filteredResults[0].name, 'B');
  const pending = page.checkPublication();
  page.onHide();
  session.contextId = 'second';
  page.onShow();
  await flush();
  publications[3].reply({ status: 'no_permission' });
  publications[2].reply(results('old'));
  await pending;
  await flush();
  assert.equal(page.data.hasViewPerm, false);
  assert.deepEqual(page.data.filteredResults, []);
});

test('有查看权的空名单不显示无权图标或无权说明，缺少名单的异常响应不能当成授权', async () => {
  const { page, publications } = fixture(true);
  await flush();
  publications[0].reply({ status: 'success' });
  await flush();
  assert.equal(page.data.hasViewPerm, false);
  assert.equal(page.data.publicationResultsFailed, true);
  page.retryWorkspaceAccess();
  publications[1].reply(results());
  await flush();
  assert.equal(page.data.hasViewPerm, true);
  assert.equal(page.data.publicationMemberCount, 0);
  const template = fs.readFileSync(home + '.wxml', 'utf8');
  const panel = template.slice(template.indexOf("activeTab === 'results'"), template.indexOf('class="card results-panel-card"'));
  assert.ok(panel.includes('copy.noVisibleResults'));
  assert.ok(!panel.includes('copy.noPermission') && !panel.includes('empty-icon-lock'));
});

test('评分任务被拒绝时仅提示对应任务，获准的结果仍可查看', async () => {
  const copy = require('../shared/locales/zh-CN/home').text;
  for (const [statusCode, status] of [[403, 'forbidden'], [200, 'forbidden'], [200, 'no_permission']]) {
    const { page, state, publications } = fixture(true);
    state.targets = { status };
    state.targetsStatus = statusCode;
    await flush();
    assert.ok(copy.scoreTargetsDenied);
    assert.equal(page.data.targetsEmptyText, copy.scoreTargetsDenied);
    assert.equal(page.data.activeTab, '', '留在加载状态，等待公示确认');
    assert.equal(page.data.publicationResultsPending, true);
    publications[0].reply(results('A'));
    await flush();
    assert.equal(page.data.activeTab, 'results');
    assert.equal(page.data.hasViewPerm, true);
    assert.equal(page.data.filteredResults[0].name, 'A');
  }
});

test('撤销评优权限清除旧候选，不影响考核结果；撤销结果权限也不清已授权的评优名单', async () => {
  const { page, activity, publications, state, resume } = fixture(true);
  const merit = { status: 'success', canViewMeritList: true, canDesignate: true, meritList: [],
    publicationId: 'merit', designationCandidates: [{ id: 'candidate' }] };
  state.merit = merit;
  await flush();
  publications[0].reply(results('A'));
  await flush();
  assert.equal(page.data.hasMeritPerm, true);
  state.merit = { status: 'error' };
  state.meritStatus = 500;
  await resume();
  assert.equal(page.data.hasMeritPerm, false);
  assert.equal(page.data.canEditMerit, false);
  assert.deepEqual(page.data.userDesigCandidates, []);
  assert.equal(page.data.hasViewPerm, true);
  assert.equal(page.data.filteredResults[0].name, 'A');
  assert.equal(publications.length, 1, '只改评优权限不重算考核结果');
  activity.canViewMeritList = true;
  activity.canViewResults = false;
  state.merit = merit;
  state.meritStatus = 200;
  await resume();
  publications[1].reply({ status: 'forbidden' }, 403);
  await flush();
  assert.equal(page.data.hasViewPerm, false);
  assert.equal(page.data.hasMeritPerm, true);
  assert.equal(page.data.userDesigCandidates[0].id, 'candidate');
});

test('同组织换岗位时，公示读取失败不会被说成组织未开放，重试可恢复原页签', async () => {
  const { page, publications, notices, session } = fixture(true);
  await flush();
  publications[0].reply(results('A'));
  await flush();
  await page.switchUserTab({ currentTarget: { dataset: { tab: 'results' } } });
  assert.equal(page.data.activeTab, 'results');
  page.onHide();
  session.contextId = 'other';
  page.onShow();
  await flush();
  assert.equal(page.data.hasViewPerm, false);
  publications[1].reply({ status: 'error' }, 500);
  await flush();
  assert.deepEqual(notices, []);
  assert.equal(page.data.publicationResultsFailed, true);
  page.retryWorkspaceAccess();
  publications[2].reply(results('B'));
  await flush();
  assert.equal(page.data.activeTab, 'results');
  assert.equal(page.data.filteredResults[0].name, 'B');
  assert.deepEqual(notices, []);
});

test('主动切换公示活动或重试遭拒才提示一次，后台刷新和已离开公示页的请求不弹提示', async () => {
  const { noViewPermission } = require('../shared/locales/zh-CN/scoringPublication');
  for (const action of ['change', 'retry', 'background', 'leave']) {
    const { page, publications, notices, resume } = fixture(true);
    await flush();
    publications[0].reply(results('A'));
    await flush();
    const choose = tab => page.switchUserTab({ currentTarget: { dataset: { tab } } });
    await choose('results');
    if (action === 'background' || action === 'retry') await resume();
    else {
      page.onScoringActivityChange({ detail: { activityId: 'b' } });
      await flush();
    }
    if (action === 'leave') await choose('scoring');
    if (action === 'retry') {
      publications[1].reply({ status: 'error' }, 500);
      await flush();
      assert.equal(page.data.publicationResultsFailed, true);
      assert.deepEqual(notices, []);
      page.retryPublication();
    }
    publications.at(-1).reply({ status: 'forbidden' }, 403);
    await flush();
    assert.equal(page.data.hasViewPerm, false);
    assert.equal(page._publicationRows, null);
    assert.equal(page.data.activeTab, 'scoring');
    assert.deepEqual(notices, ['change', 'retry'].includes(action) ? [noViewPermission] : [], action);
  }
});

test('无评分规则、岗位资料缺失、活动状态及读取失败均不冒充查看权限不足', async () => {
  const copy = require('../shared/locales/zh-CN/home').text;
  const { roleUnavailable } = require('../shared/locales/zh-CN/requestFeedback');
  const { page, publications } = fixture(true);
  await flush();
  publications[0].reply(results('A'));
  await flush();
  for (const [status, expected] of [
    ['missing_rule', copy.noVisibleTargets], ['invalid_scorer', copy.scorerUnavailable],
    ['invalid_role', roleUnavailable], ['activity_paused', copy.activityPaused],
    ['activity_not_started', copy.activityNotStarted], ['activity_ended', copy.activityEnded],
    ['error', copy.refreshTargetsLater], ['success', copy.refreshTargetsLater]
  ]) {
    page.processRateTargetsResult({ status, message: 'server detail' });
    assert.ok(expected);
    assert.equal(page.data.targetsEmptyText, expected, status);
    assert.equal(page.data.hasViewPerm, true);
  }
});

test('连续切换活动时，在新目录到达前也不能接受上次公示的拒绝', async () => {
  const { page, state, publications, notices } = fixture(true);
  const change = activityId => page.onScoringActivityChange({ detail: { activityId } });
  await flush();
  publications[0].reply(results('A'));
  await flush();
  await page.switchUserTab({ currentTarget: { dataset: { tab: 'results' } } });
  change('b');
  await flush();
  state.pauseDirectory = true;
  change('a');
  publications[1].reply({ status: 'forbidden' }, 403);
  await flush();
  assert.deepEqual(notices, []);
  state.completeDirectory();
  await flush();
  publications[2].reply(results('A'));
  await flush();
  assert.equal(page.data.activeTab, 'results');
  assert.equal(page.data.filteredResults[0].name, 'A');
});

test('恢复评优草稿或核对保存时，撤下公示和活动消失均不误报无权', async () => {
  const { notPublished } = require('../shared/locales/zh-CN/scoringPublication');
  const { resourceUnavailable, unknownTitle, forbidden } = require('../shared/locales/zh-CN/requestFeedback');
  for (const [status, expected] of [['not_published', notPublished], ['activity_not_found', resourceUnavailable],
    ['forbidden', forbidden]]) {
    for (const draft of [true, false]) {
      const { page, state, publications, notices, titles } = fixture(true);
      state.merit = { status: 'success', canViewMeritList: true, canDesignate: true, meritList: [],
        publicationId: 'merit', designationCandidates: [{ id: 'candidate' }] };
      await flush();
      publications[0].reply(results('A'));
      await flush();
      await page.switchUserTab({ currentTarget: { dataset: { tab: 'meritList' } } });
      state.merit = { status };
      if (draft) {
        page._meritDraft = { activityId: 'a', selected: ['candidate'] };
        await page.checkPublication({ results: false });
      } else {
        page._meritEditor = { submitted: ['candidate'] };
        page.setData({ showUserDesigPopup: true, userDesigSaveUnknown: true });
        await page.refreshMeritAfterSave();
      }
      assert.equal(page.data.hasMeritPerm, false);
      assert.equal(page.data.hasViewPerm, true);
      assert.deepEqual(page.data.userDesigCandidates, []);
      assert.equal(page.data.showUserDesigPopup, false);
      assert.deepEqual(notices, [expected]);
      if (!draft || status !== 'forbidden') assert.equal(titles[0], draft ? page.data.copy.meritList : unknownTitle);
    }
  }
});
