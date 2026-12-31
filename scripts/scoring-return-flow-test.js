'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');
const applyScoreData = require('./lib/applyScoreData');
const copy = require('../miniprogram/locales/zh-CN/home').text;
const homeRoute = 'subpackages/workspace/pages/home/home';
const scoreRoute = 'subpackages/scoring/pages/score/score';
const activities = [
  { id: 'A', name: '活动甲', targetKind: 'person', isCurrent: true },
  { id: 'B', name: '活动乙', targetKind: 'object' }
];
const scorer = { id: 'person', assignmentId: 'assignment', contextId: 'role', organizationId: 'org', name: '评分人' };
const context = { contextId: 'role', organizationId: 'org', role: 'user' };
const authPath = require.resolve('../miniprogram/utils/authContext');
require.cache[authPath] = { loaded: true, exports: {
  hasActiveUserAssignment: () => true, getRuntimeProfile: () => scorer, getActiveWorkContext: () => context,
  refreshCatalog: async () => ({ status: 'success' }), normalizeProfile: value => value, updateRuntimeProfile: (_, value) => value
} };
const stack = [];
global.getCurrentPages = () => stack.slice();
const session = { orgId: 'org', contextId: 'role', role: 'user', token: 'offline', version: 1 };
global.wx = {
  getStorageSync: key => key === 'authSession' ? session : '', setStorageSync() {},
  nextTick: queueMicrotask, getDeviceInfo: () => ({ platform: 'ios' }), setNavigationBarTitle() {},
  getWindowInfo: () => ({ windowWidth: 390, windowHeight: 844 }), pageScrollTo() {},
  navigateTo(options) { open(options.url); options.success({}); },
  navigateBack() { stack.pop().onUnload(); stack.at(-1).onShow(); }
};
const toast = require('../miniprogram/utils/appToast');
toast.showToast = () => {};
toast.showModal = options => options.success?.({ confirm: false });
const pages = {};
for (const route of [homeRoute, scoreRoute]) {
  global.Page = definition => { pages[route] = definition; };
  require('../miniprogram/' + route);
}

function open(url) {
  const [route, query] = url.slice(1).split('?');
  stack.at(-1)?.onHide();
  const page = {
    ...pages[route], route, data: JSON.parse(JSON.stringify(pages[route].data)),
    setData(patch, done) { applyScoreData(this.data, patch); done?.(); },
    selectComponent() { return null; }, _setupStickyObserver() {}, _checkSticky() {}, scrollToQuestion() {}, flashKey() {},
    _schedule(fn) { queueMicrotask(fn); }
  };
  stack.push(page);
  page.onLoad(Object.fromEntries(new URLSearchParams(query)));
  page.onShow();
  return page;
}

const tick = () => new Promise(resolve => setImmediate(resolve));
const rows = home => home.data.targetGroups.flatMap(group => group.targets);
async function edit(home, index = 0) {
  home.selectTarget({ currentTarget: { dataset: rows(home)[index] } });
  await tick();
  assert.equal(stack.at(-1).route, scoreRoute);
  return stack.at(-1);
}
function put(page, value) {
  page.onQuickScoreTap({ currentTarget: { dataset: { questionIndex: 0, value: String(value) } } });
}

// 真实页面、导航生命周期及请求封装。只替换网络，对人员和对象故意使用相同的行标识。
function fixture(t, { loseReceipt = false } = {}) {
  t.after(() => { while (stack.length) stack.pop().onUnload(); });
  const pending = new Map();
  const calls = [];
  const records = new Map();
  wx.request = options => {
    const name = options.url.split('/api/')[1];
    const data = options.data;
    calls.push({ name, data });
    const reply = (result, statusCode = 200) => queueMicrotask(() => options.success({ statusCode, data: structuredClone(result) }));
    const timeout = () => queueMicrotask(() => options.fail({ errMsg: 'request:fail timeout' }));
    const intercept = pending.get(name);
    if (intercept) {
      pending.delete(name);
      return intercept({ reply, timeout });
    }
    if (name === 'listAccessibleScoreActivities') return reply({ status: 'success', list: activities });
    const currentActivity = activities.find(row => row.id === data.activityId);
    const recordKey = id => data.activityId + '/' + id;
    const target = id => currentActivity.targetKind === 'object'
      ? { id, name: '对象' + id, objectId: id, targetKind: 'object', groupName: id }
      : { id, name: '成员' + id, assignmentId: id, identity: id };
    if (name === 'getRateTargets') return reply({ status: 'success', scorer, currentActivity,
      targets: ['one', 'two'].map(id => {
        const isScored = records.has(recordKey(id));
        return { ...target(id), isScored, scoreStatus: isScored ? 'scored' : 'pending',
          scoreStatusText: isScored ? copy.scoreStatusScored : copy.pendingScore };
      }) });
    const saved = records.get(recordKey(data.targetId));
    if (name === 'getScoreFormData') return reply({ status: 'success', currentActivity, scorer,
      target: target(data.targetId), rule: { templateConfigSignature: 'signature' },
      existingRecord: saved ? { id: 'record', revisionNumber: saved.revision, templateConfigSignature: 'signature' } : null,
      templateBundle: { questions: [{ id: 'q', templateId: 't', templateName: '评价', questionIndex: 1,
        globalQuestionIndex: 1, question: '表现', minValue: 0, startValue: 0, maxValue: 10, stepValue: 1,
        score: saved ? String(saved.score) : '', isUnknown: false }] } });
    if (name === 'submitScoreRecord') {
      assert.equal(data.existingRecordRevision, saved?.revision || 0);
      assert.equal(data.scorerAssignmentId, scorer.assignmentId);
      const revision = data.existingRecordRevision + 1;
      records.set(recordKey(data.targetId), { score: data.answers[0].score, revision });
      if (loseReceipt) return timeout();
      return reply({ status: 'success', updated: !!saved, revisionNumber: revision, recordId: 'record' });
    }
    if (['getPublicResults', 'getPublicMeritList'].includes(name)) return reply({ status: 'not_published' });
    if (name === 'listObjectiveScoreItems') return reply({ status: 'success', items: [], list: [] });
    return reply({ status: 'success', role: 'user', access: { role: 'user', capabilities: [] } });
  };
  return {
    start: async (activity = '') => {
      const home = open('/' + homeRoute + '?subApp=scoring&activityId=' + activity);
      await tick();
      return home;
    },
    count: name => calls.filter(item => item.name === name).length,
    once: (name, handler) => pending.set(name, handler)
  };
}

test('改分返回仍回读名单，内容不变时不重传，岗位或状态变化时只更新对应行', async t => {
  const api = fixture(t);
  const home = await api.start();
  const first = await edit(home, 1);
  put(first, 7);
  await first.submitScore();
  await tick();
  const revised = await edit(home, 1);
  put(revised, 9);
  const changes = [];
  const setData = home.setData;
  home.setData = function (patch, done) {
    changes.push(...Object.keys(patch).filter(key => key.startsWith('targetGroups')));
    setData.call(this, patch, done);
  };
  const reads = api.count('getRateTargets');
  await revised.submitScore();
  await tick();
  assert.equal(api.count('getRateTargets'), reads + 1);
  assert.equal(api.count('submitScoreRecord'), 2);
  assert.deepEqual(changes, []);
  assert.deepEqual(home.data.scoringStats, { total: 2, scored: 1, pending: 1 });

  const targets = rows(home).map(({ _roleTags, ...target }) => target);
  const refresh = () => home.processRateTargetsResult({ status: 'success', targets }, { preserveExisting: true });
  targets[1].assignmentLabel = { departmentName: '甲' };
  refresh();
  assert.deepEqual(changes.splice(0), ['targetGroups[1].targets[0]']);
  targets[1].assignmentLabel = { departmentName: '乙' };
  refresh();
  assert.deepEqual(changes.splice(0), ['targetGroups[1].targets[0]']);
  assert.equal(rows(home)[1].assignmentLabel.departmentName, '乙');
  Object.assign(targets[0], { scoreStatus: 'scored', isScored: true, scoreStatusText: copy.scoreStatusScored });
  refresh();
  assert.deepEqual(changes.splice(0), ['targetGroups[0].targets[0]']);
  assert.deepEqual(home.data.scoringStats, { total: 2, scored: 2, pending: 0 });
});

test('名单同组调序、换组及人员移除时保留服务端完整的最新顺序', async t => {
  const home = await fixture(t).start('B');
  const targets = rows(home).map(row => ({ ...row, groupName: '组' }));
  const refresh = () => home.processRateTargetsResult({ status: 'success', targets }, { preserveExisting: true });
  refresh();
  assert.equal(home.data.targetGroups.length, 1);
  targets.reverse();
  refresh();
  assert.deepEqual(rows(home).map(row => row.id), ['two', 'one']);
  targets[0].groupName = '新组';
  refresh();
  assert.deepEqual(home.data.targetGroups.map(group => group.identity), ['新组', '组']);
  targets.shift();
  refresh();
  assert.deepEqual(rows(home).map(row => row.id), ['one']);
  targets.pop();
  refresh();
  assert.deepEqual(rows(home), []);
  assert.deepEqual(home.data.scoringStats, { total: 0, scored: 0, pending: 0 });
});

test('首次评分返回时重读超时，仅标记提交行。改分不重复加，重试只读，撤权清空', async t => {
  const api = fixture(t);
  const home = await api.start();
  const page = await edit(home, 1);
  put(page, 7);
  api.once('getRateTargets', ({ timeout }) => timeout());
  page.submitScore();
  await tick();
  assert.deepEqual(home.data.scoringStats, { total: 2, scored: 1, pending: 1 });
  assert.deepEqual(rows(home).map(row => row.scoreStatus), ['pending', 'scored']);
  assert.equal(rows(home)[1].scoreStatusText, copy.scoreStatusScored);
  assert.equal(home.data.targetsEmptyText, copy.scoreSubmittedRefreshFailed);
  assert.equal(home.data.targetsRetry, true);
  const revised = await edit(home, 1);
  assert.equal(revised.data.questionList[0].score, '7');
  put(revised, 9);
  api.once('getRateTargets', ({ reply }) => reply({ status: 'error' }));
  revised.submitScore();
  await tick();
  assert.equal(home.data.scoringStats.scored, 1);
  assert.equal(home.data.targetsEmptyText, copy.scoreSubmittedRefreshFailed);
  home.retryScoreTargets();
  home.retryScoreTargets();
  await tick();
  assert.equal(home.data.targetsRetry, false);
  assert.equal(api.count('getRateTargets'), 4);
  assert.equal(api.count('submitScoreRecord'), 2);
  const check = await edit(home, 1);
  assert.equal(check.data.questionList[0].score, '9');
  api.once('getRateTargets', ({ reply }) => reply({ status: 'forbidden' }, 403));
  wx.navigateBack();
  await tick();
  assert.deepEqual(rows(home), []);
  assert.equal(home.data.targetsRetry, false);
  assert.equal(home.data.targetsEmptyText, copy.scoreTargetsDenied);
});

test('切到对象活动后保存，目录超时重试找回原活动和原记录，撤权不回退到默认活动', async t => {
  const api = fixture(t);
  const home = await api.start();
  home.onScoringActivityChange({ detail: { activityId: 'B' } });
  await tick();
  const page = await edit(home);
  put(page, 0);
  api.once('listAccessibleScoreActivities', ({ timeout }) => timeout());
  page.submitScore();
  await tick();
  assert.equal(home.data.scoringActivitiesError, copy.scoreSubmittedActivitiesFailed);
  assert.deepEqual(rows(home), []);
  await home.loadScoringActivities();
  await tick();
  assert.equal(home.data.currentActivity.id, 'B');
  const reopened = await edit(home);
  assert.equal(reopened.data.questionList[0].score, '0');
  assert.equal(reopened.data.existingRecordRevision, 1);
  const revoke = ({ reply }) => reply({ status: 'success', list: [activities[0]] });
  api.once('listAccessibleScoreActivities', revoke);
  wx.navigateBack();
  await tick();
  api.once('listAccessibleScoreActivities', revoke);
  await home.loadScoringActivities();
  assert.equal(home.data.currentActivity, null);
  assert.deepEqual(rows(home), []);
  assert.equal(api.count('submitScoreRecord'), 1);
});

test('后台收到活动目录只补读目录，保留草稿，失败可重试，不重发提交', async t => {
  const api = fixture(t);
  const home = await api.start('B');
  let release;
  api.once('listAccessibleScoreActivities', ({ reply }) => { release = () => reply({ status: 'success', list: activities }); });
  const page = await edit(home);
  put(page, 5);
  page.onHide();
  release();
  await tick();
  api.once('listAccessibleScoreActivities', ({ timeout }) => timeout());
  page.onShow();
  await tick();
  assert.ok(page.data.scoringActivitiesError);
  await page.loadScoringActivities();
  assert.equal(page.data.scoringActivitiesError, '');
  assert.equal(page.data.scoringActivities.length, 2);
  assert.equal(page.data.currentActivity.id, 'B');
  assert.equal(page.data.scoreDraftDirty, true);
  assert.equal(page.data.questionList[0].score, '5');
  page.onHide();
  page.onShow();
  assert.equal(api.count('listAccessibleScoreActivities'), 4);
  assert.equal(api.count('getScoreFormData'), 1);
  api.once('getRateTargets', ({ timeout }) => timeout());
  page.submitScore();
  page.onHide();
  await tick();
  assert.equal(home.data.scoringStats.scored, 0);
  page.onShow();
  await tick();
  assert.equal(home.data.scoringStats.scored, 1);
  assert.equal(rows(home)[0].objectId, 'one');
  assert.equal(rows(home)[0].isScored, true);
  assert.equal(api.count('submitScoreRecord'), 1);
});

test('提交回执丢失后校验原答卷，不重复写入，过期活动目录不能覆盖回到前台的新列表', async t => {
  const api = fixture(t, { loseReceipt: true });
  const home = await api.start();
  let late;
  api.once('listAccessibleScoreActivities', ({ reply }) => { late = () => reply({ status: 'success', list: [] }); });
  const page = await edit(home);
  put(page, 8);
  page.onHide();
  page.onShow();
  await tick();
  late();
  await tick();
  assert.equal(page.data.scoringActivities.length, 2);
  assert.equal(page.data.questionList[0].score, '8');
  api.once('getRateTargets', ({ timeout }) => timeout());
  page.submitScore();
  await tick();
  assert.equal(stack.at(-1), home);
  assert.equal(home.data.scoringStats.scored, 1);
  assert.equal(home.data.targetsEmptyText, copy.scoreSubmittedRefreshFailed);
  assert.equal(api.count('getScoreFormData'), 2);
  assert.equal(api.count('submitScoreRecord'), 1);
});

test('填写页切换活动只返回原名单，每次仅重读一次，取消或导航失败仍保留草稿', async t => {
  const api = fixture(t);
  const home = await api.start();
  const change = (page, activityId) => page.onScoringActivityChange({ detail: { activityId } });
  for (const id of ['B', 'A', 'B']) {
    const page = await edit(home);
    const lists = api.count('listAccessibleScoreActivities');
    const reads = api.count('getRateTargets');
    await change(page, id);
    await tick();
    assert.equal(stack.length, 1);
    assert.equal(stack[0], home);
    assert.equal(home.data.currentActivity.id, id);
    assert.equal(api.count('listAccessibleScoreActivities'), lists + 1);
    assert.equal(api.count('getRateTargets'), reads + 1);
  }
  const page = await edit(home);
  put(page, 3);
  await change(page, 'A');
  assert.equal(stack.at(-1), page);
  assert.equal(page.data.scoreDraftDirty, true);
  t.mock.method(toast, 'showModal', options => options.success?.({ confirm: true }));
  const failed = t.mock.method(wx, 'navigateBack', options => options.fail());
  await change(page, 'A');
  await tick();
  assert.equal(home._requestedScoringActivityId, '');
  assert.equal(page.data.scoreDraftDirty, true);
  assert.equal(page.data.questionList[0].score, '3');
  failed.mock.restore();
  await change(page, 'A');
  await tick();
  assert.equal(stack.length, 1);
  assert.equal(home.data.currentActivity.id, 'A');
  assert.equal(api.count('submitScoreRecord'), 0);
});

test('直达填写页或上一页并非当前身份的评分名单时，不向旧页传递活动', async t => {
  const api = fixture(t);
  const redirects = [];
  wx.redirectTo = options => { redirects.push(options.url); options.fail(); };
  t.after(() => { delete wx.redirectTo; });
  const page = open('/' + scoreRoute + '?activityId=A&targetId=one');
  await tick();
  const change = () => page.onScoringActivityChange({ detail: { activityId: 'B' } });
  await change();
  await tick();
  stack.pop().onUnload();
  const home = await api.start();
  const score = await edit(home);
  home._orgContextSnapshot = { ...session, contextId: 'other' };
  await score.onScoringActivityChange({ detail: { activityId: 'B' } });
  await tick();
  assert.deepEqual(redirects, Array(2).fill('/' + homeRoute + '?subApp=scoring&activityId=B'));
  assert.equal(home._requestedScoringActivityId, '');
  assert.equal(stack.at(-1), score);
});

test('未确认、目标不同、活动不同或身份不同均不改名单，初次加载失败提供重试', async t => {
  const api = fixture(t);
  api.once('getRateTargets', ({ timeout }) => timeout());
  const home = await api.start();
  assert.equal(home.data.targetsRetry, true);
  assert.equal(home.data.targetsEmptyText, copy.refreshTargetsLater);
  home.retryScoreTargets();
  await tick();
  const page = await edit(home);
  put(page, 6);
  api.once('submitScoreRecord', ({ reply }) => reply({ status: 'score_revision_conflict' }));
  page.submitScore();
  await tick();
  assert.equal(home._submittedScore, null);
  for (const args of [['A', 'two', 'two'], ['B', 'one', 'one'], ['A', 'one', 'two']]) {
    home.rememberScoreSubmission(...args);
    assert.equal(home.applySubmittedScore(), false);
  }
  home._orgContextSnapshot = { ...session, contextId: 'other' };
  home.rememberScoreSubmission('A', 'one', 'one');
  assert.equal(home.applySubmittedScore(), false);
  assert.equal(home.data.scoringStats.scored, 0);
  assert.equal(rows(home)[0].scoreStatus, 'pending');
});
