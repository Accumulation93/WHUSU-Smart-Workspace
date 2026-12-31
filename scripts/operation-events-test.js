'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { walkElements } = require('./lib/wxmlElements');
const operations = require('../miniprogram/utils/operationEvents');
const manifest = require('../server/src/config/operationActions.json');
const adminRoute = 'subpackages/workspace/pages/admin/admin';
const scoreRoute = 'subpackages/scoring/pages/score/score';
const portalRoute = 'subpackages/main/pages/portal/portal';

function setup(t, transport) {
  const events = [];
  const page = { route: adminRoute };
  const active = { token: 'test-only', orgId: 'org-a', contextId: 'context-a', role: 'admin', version: 1 };
  const app = { globalData: { __authSessionSnapshot: active } };
  const session = {
    getSnapshot: () => ({ ...active }),
    isCurrent: snapshot => Object.keys(snapshot).every(key => snapshot[key] === active[key])
  };
  const calls = [];
  const originals = {};
  let current = page;
  const install = {
    getApp: () => app,
    getCurrentPages: () => [current],
    Behavior: value => value,
    wx: { request(options) { calls.push(options); } }
  };
  for (const [key, value] of Object.entries(install)) {
    originals[key] = global[key];
    global[key] = value;
  }
  const client = operations.create(session, transport || ((batch, done) => { events.push(...batch); done(); }));
  app._operations = client;
  t.after(() => {
    client.flush(true);
    for (const [key, original] of Object.entries(originals)) {
      if (original === undefined) delete global[key];
      else global[key] = original;
    }
  });
  return { client, events, page, active, calls, go: route => { current = { route }; } };
}

test('仅记录离散原生手势，屏蔽键盘、转发方法及全部用户输入', t => {
  const { client, events } = setup(t);
  let reads = 0;
  const tap = { timeStamp: 1, type: 'tap' };
  for (const key of ['detail', 'currentTarget', 'target', 'value', 'dataset', 'touches', 'mark']) {
    Object.defineProperty(tap, key, { get() { reads++; throw Error(key); } });
  }
  const methods = {
    toggleUnknown(e) { this.count++; this.submitScore(e); return this; },
    submitScore() { this.count++; },
    onKeyboardTap() { this.count++; },
    forwarded() { this.count++; }
  };
  operations.use('!forwarded').definitionFilter({ methods });
  const page = { ...methods, count: 0 };
  assert.equal(page.toggleUnknown(tap), page);
  page.forwarded({ timeStamp: 2, type: 'tap' });
  page.onKeyboardTap({ timeStamp: 3, type: 'tap' });
  page.submitScore({ timeStamp: 4, type: 'input' });
  page.submitScore({ timeStamp: 5, type: 'touchmove' });
  page.submitScore({ timeStamp: 6, type: 'tap' });
  page.submitScore({ get timeStamp() { throw Error('unavailable'); } });
  assert.equal(page.count, 8);
  assert.equal(reads, 0);
  client.flush();
  assert.deepEqual(events.map(event => event.action), ['toggleUnknown', 'submitScore']);
  for (const event of events) {
    assert.deepEqual(Object.keys(event), ['eventId', 'at', 'kind', 'page', 'action']);
    assert.equal(event.eventId.split('-')[1], event.at.toString(36));
    assert.match(event.eventId, /^mp-[a-z0-9]{8,10}-[a-z0-9]{8}-[0-9]{1,10}$/);
    assert(manifest.actions.includes(event.action));
  }
  for (const name of ['onKbKey', 'onKbBackspace', 'onKeyboardTap', 'onPhysicalConfirm', 'onKeyboardBackspace']) {
    assert(!manifest.actions.includes(name));
  }
  assert(!operations.eligible('change', 'onResultDashboardChange', 'list-filter-row'));
  assert(!operations.eligible('input', 'onInput', 'input'));
});

test('未登录、查询参数及迟到的旧页面关闭均不附着到新身份', t => {
  const { client, page, events, active } = setup(t);
  client.record('enter', 'page_show', { route: 'subpackages/main/pages/login/login' });
  client.record('enter', 'page_show', { route: adminRoute + '?person=secret' });
  active.role = '';
  client.record('enter', 'page_show', page);
  active.role = 'admin';
  client.record('enter', 'page_show', page);
  client.record('enter', 'page_show', page);
  client.flush(true);
  assert.equal(events.length, 1);
  active.contextId = 'context-b';
  client.record('leave', 'page_hide', page);
  client.record('enter', 'page_show', { route: scoreRoute });
  active.token = 'changed';
  client.flush();
  assert.equal(events.length, 1);
  client.record('enter', 'page_show', { route: portalRoute });
  client.flush(true);
  assert.deepEqual(events.map(row => row.page), [adminRoute, portalRoute]);
});

test('单批最多 16 条，网络完成前保留待上送动作，已发批次不重试', t => {
  const sent = [];
  const { client, page } = setup(t, (items, done) => sent.push({ items, done }));
  for (let index = 0; index < 36; index++) client.record('submitScore', 'tap', page, index);
  client.flush();
  client.flush();
  assert.equal(sent.length, 1);
  sent[0].done({ statusCode: 503 });
  client.flush();
  sent[1].done({ statusCode: 429 });
  client.flush();
  assert.deepEqual(sent.map(batch => batch.items.length), [16, 16, 4]);
  const ids = sent.flatMap(batch => batch.items.map(item => item.eventId));
  assert.equal(new Set(ids).size, 36);
  assert(sent.every(batch => Buffer.byteLength(JSON.stringify({ events: batch.items })) < 8192));
  sent[2].done();
  client.flush();
  assert.equal(sent.length, 3);
});

test('请求尚未发出时同步异常保留动作，不影响下一次主动上送', t => {
  const sent = [];
  let unavailable = true;
  const { client, page } = setup(t, (items, done) => {
    if (unavailable) throw Error('bridge offline');
    sent.push(...items);
    done();
  });
  client.record('onCardTap', 'tap', page, 1);
  client.flush();
  unavailable = false;
  client.flush();
  client.flush();
  assert.equal(sent.length, 1);
});

test('共用弹框只记录实际展示和有效确认，不记录标题、正文、录入值或重复响应', async t => {
  const { client, events } = setup(t);
  const toast = require('../miniprogram/utils/appToast');
  let id;
  const host = { render(payload) { if (payload && payload.dialog) id = payload.dialog.id; } };
  toast.registerInstance(host);
  toast.registerInstance(host);
  const answer = toast.showModal({ title: 'private-title', content: 'private-body', editable: true });
  toast.answerDialog(host, id + 1, 'cancel');
  toast.answerDialog(host, id, 'confirm', 'private-value');
  toast.answerDialog(host, id, 'confirm', 'private-value');
  assert.equal((await answer).content, 'private-value');
  toast.unregisterInstance(host);
  toast.unregisterInstance(host);
  client.flush();
  assert.deepEqual(events.map(row => row.action), ['enter', 'showDialog', 'confirmDialog', 'leave']);
  assert(!JSON.stringify(events).includes('private'));
});

test('业务失败归属发起页，轨迹请求使用独立通道，不重放或触发业务登录', async t => {
  const api = require('../miniprogram/utils/api');
  const { client, calls, go } = setup(t, api.sendOperations);
  const request = api.callFunction({ name: 'getScoreResults', data: { filter: 'private-filter' } });
  go(scoreRoute);
  calls[0].fail({ errMsg: 'private-details' });
  await assert.rejects(request);
  const rejected = api.callFunction({ name: 'getScoreResults' });
  calls[1].success({ statusCode: 200, data: { status: 'error', message: 'private-reason' } });
  await rejected;
  client.flush();
  assert.equal(calls.length, 3);
  const log = calls[2];
  assert.equal(log.method, 'POST');
  assert(log.url.endsWith('/api/operationEvents'));
  assert.equal(log.header.Authorization, 'Bearer test-only');
  assert.deepEqual(log.data.events.map(row => [row.action, row.page]), [
    ['networkFailure', adminRoute], ['requestRejected', scoreRoute]
  ]);
  assert(!/private|test-only|context-a|org-a/.test(JSON.stringify(log.data)));
  log.complete({ statusCode: 401 });
  client.flush();
  assert.equal(calls.length, 3);
});

test('看板的三个筛选入口都由看板负责记录', () => {
  const found = [];
  const file = path.resolve(__dirname, '../miniprogram/subpackages/scoring/pages/admin/adminWorkbenchContent.wxml');
  walkElements(fs.readFileSync(file, 'utf8'), node => {
    if (node.name !== 'list-filter-row' || !['onComparisonChange', 'onResultDashboardChange'].includes(node.attrs.bindchange)) return;
    assert.equal(node.attrs['owner-tracks-choice'], '{{true}}');
    found.push(node.attrs.id);
  });
  assert.deepEqual(found, ['result-dashboard-filter', 'comparison-groups', 'comparison-metrics']);
});

for (const source of ['subpackages/scoring', 'subpackages/workspace/package-resources/subpackages/scoring']) {
  test('真实看板与筛选器单次手势只上送一个固定动作，核对 ' + source, t => {
    const { client, events } = setup(t);
    const original = global.Component;
    let filter;
    global.Component = value => { filter = value; };
    const filterPath = require.resolve('../miniprogram/components/list-filter-row/list-filter-row');
    delete require.cache[filterPath];
    try { require(filterPath); } finally {
      delete require.cache[filterPath];
      if (original === undefined) delete global.Component;
      else global.Component = original;
    }
    const result = require('../miniprogram/' + source + '/pages/admin/modules/resultBehavior');
    for (const behavior of filter.behaviors) if (behavior.definitionFilter) behavior.definitionFilter(filter);
    const keys = ['summary', 'progress', 'scores', 'records', 'objective', 'unknown', 'scorers', 'tasks', 'comparison'];
    const options = keys.map((key, i) => ({ choiceToken: i + 1, label: 'private-' + key }));
    const dashboard = { options, index: 0 };
    const page = {
      ...result.methods, data: { resultDashboard: dashboard, loadingMap: {} },
      _resultDashboardPanels: keys.slice(1).map(key => ({ key })),
      setData(patch) {
        for (const [key, value] of Object.entries(patch)) dashboard[key.split('.')[1]] = value;
      }
    };
    let stamp = 1;
    const component = { ...filter.methods, properties: { ownerTracksChoice: true }, data: { options, value: 0 },
      triggerEvent(name, detail) {
        assert.equal(name, 'change');
        page.onResultDashboardChange({ type: name, timeStamp: ++stamp, detail });
        this.data.value = dashboard.index;
      }
    };
    for (const index of [1, 2, 3, 4, 5, 6, 7, 8, 0, 0]) {
      component.choose({ type: 'tap', timeStamp: ++stamp,
        currentTarget: { dataset: { index, choiceToken: index + 1, secret: 'private-field' } } });
    }
    page.data.loadingMap.results = true;
    page.onResultDashboardChange({ detail: { value: 1 } });
    operations.dashboard('panel', '__proto__');
    operations.dashboard('panel', 'private-key');
    client.flush();
    assert.deepEqual(events.map(row => row.action), [
      'scoreBoardProgress', 'scoreBoardScores', 'scoreBoardRecords', 'scoreBoardObjective', 'scoreBoardUnknown',
      'scoreBoardScorers', 'scoreBoardTasks', 'scoreBoardComparison', 'scoreBoardSummary'
    ]);
    assert(events.every(row => row.kind === 'change' && manifest.actions.includes(row.action)));
    assert(!JSON.stringify(events).includes('private'));
    component.properties.ownerTracksChoice = false;
    component.choose({ type: 'tap', timeStamp: ++stamp, currentTarget: { dataset: { index: 1, choiceToken: 2 } } });
    client.flush();
    assert.equal(events[9].action, 'choose');
  });
}

test('分组对比记录固定的四种范围与六种指标，不携带分组名称', t => {
  const { client, events } = setup(t);
  const result = require('../miniprogram/subpackages/scoring/pages/admin/modules/resultBehavior');
  const dimensions = ['department', 'workGroup', 'identity', 'groupName'];
  const metrics = ['mean', 'progress', 'records', 'objective', 'scorers', 'tasks'];
  const dashboard = { panel: { key: 'comparison', dimension: 0, metric: 0 }, index: 1 };
  const page = {
    ...result.methods, data: { resultDashboard: dashboard, loadingMap: {} },
    _scoreComparisons: dimensions.map(key => ({
      key, label: 'private-name', metrics: metrics.map(key => ({ key, label: 'private-label', rows: [] }))
    })),
    _resultDashboardPanels: [dashboard.panel],
    setData(patch) { dashboard.panel = patch['resultDashboard.panel']; }
  };
  const switchTo = (field, value) => page.onComparisonChange({
    currentTarget: { dataset: { field, extra: 'private' } }, detail: { value }
  });
  for (const index of [1, 2, 3, 0, 0, 99]) switchTo('dimension', index);
  for (const index of [1, 2, 3, 4, 5, 0, 0, 99]) switchTo('metric', index);
  switchTo('unknown', 1);
  client.flush();
  assert.deepEqual(events.map(row => row.action), [
    'compareByWorkGroup', 'compareByIdentity', 'compareByGroup', 'compareByDepartment',
    'compareProgress', 'compareRecords', 'compareObjective', 'compareScorers', 'compareTasks', 'compareMean'
  ]);
  assert(events.every(row => row.kind === 'change' && manifest.actions.includes(row.action)));
  assert(!JSON.stringify(events).includes('private'));
});

test('真实会话切换在旧授权下发送旧批次，迟到回调不干涉新角色', t => {
  const session = require('../miniprogram/utils/orgSession');
  const api = require('../miniprogram/utils/api');
  const { calls, page } = setup(t);
  global.wx.setStorage = () => {};
  const client = operations.create(session, api.sendOperations);
  global.getApp()._operations = client;
  t.after(() => client.flush(true));
  operations.signal('enter', null, page);
  session.commitFastContext({ token: 'new-only', role: 'user', contextId: 'context-b', orgId: 'org-b' });
  assert.equal(calls.length, 1);
  assert.equal(calls[0].header.Authorization, 'Bearer test-only');
  assert.equal(calls[0].header['X-Active-Org'], 'org-a');
  operations.signal('leave', null, page);
  operations.signal('enter', null, { route: scoreRoute });
  calls[0].complete({ statusCode: 401 });
  client.flush();
  assert.equal(calls.length, 2);
  assert.equal(calls[1].header.Authorization, 'Bearer new-only');
  assert.equal(calls[1].header['X-Role'], 'user');
  assert.equal(calls[1].header['X-Active-Org'], 'org-b');
  assert.deepEqual(calls.map(call => call.data.events.map(row => [row.action, row.page])),
    [[['enter', adminRoute]], [['enter', scoreRoute]]]);
  calls[1].complete();
});

test('10 秒到时自动上送，满批立即调度，退出取消旧定时器', t => {
  const { client, events, page } = setup(t);
  t.mock.timers.enable({ apis: ['setTimeout'] });
  client.record('toggleUnknown', 'tap', page, 1);
  t.mock.timers.tick(9999);
  assert.equal(events.length, 0);
  t.mock.timers.tick(1);
  assert.equal(events.length, 1);
  for (let i = 2; i <= 17; i++) client.record('submitScore', 'tap', page, i);
  assert.equal(events.length, 1);
  t.mock.timers.tick(0);
  assert.equal(events.length, 17);
  client.record('leave', 'page_hide', page);
  client.flush(true);
  t.mock.timers.tick(10000);
  assert.equal(events.length, 18);
});
