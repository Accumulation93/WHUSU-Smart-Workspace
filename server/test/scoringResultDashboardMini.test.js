'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');
const copy = require('../../shared/locales/zh-CN/scoreDashboard');
const appToast = require('../../miniprogram/utils/appToast');
const resultCopy = require('../../shared/locales/zh-CN/generated/subpackages/scoring/pages/admin/modules/resultBehavior');

// 独立管理页和内嵌工作台共用这组行为。只替代微信宿主和网络，保留实际加载、筛选、排序和明细方法。
global.Behavior = definition => definition;
global.wx = {
  getStorageSync(key) {
    if (key === 'authSession') return { orgId: 'org', contextId: 'admin', role: 'admin' };
  },
  getSystemInfoSync: () => ({ windowWidth: 390 })
};
const workbench = require('../../miniprogram/subpackages/scoring/pages/admin/adminWorkbenchBehavior');
delete global.Behavior;
test.after(() => { delete global.wx; });

const people = { id: 'people', name: 'A', targetKind: 'person' };
const objects = { id: 'objects', name: 'B', targetKind: 'object' };
const event = dataset => ({ currentTarget: { dataset } });

function fixture(responses, initial = {}) {
  const behaviors = [...workbench.behaviors, workbench];
  const defaults = Object.assign({}, ...behaviors.map(behavior => behavior.data));
  const page = {
    ...Object.assign({}, ...behaviors.map(behavior => behavior.methods)),
    _pageVisible: true, _pageVisibilityGeneration: 1,
    calls: [], patches: [],
    data: {
      ...JSON.parse(JSON.stringify(defaults)),
      activeTab: 'results', currentActivityId: people.id, currentActivityTargetKind: people.targetKind,
      activityList: [people, objects], ruleForm: {}, scoringWorkspace: true,
      authorizationEnforced: true, hasPermission: true, canReadScoreResults: true, canReadScoreTasks: true,
      systemConfig: { timezone: 'Asia/Shanghai' }, ...initial
    },
    setData(patch, done) {
      this.patches.push(Object.keys(patch));
      for (const [key, value] of Object.entries(patch)) {
        const parts = key.replace(/\[(\d+)\]/g, '.$1').split('.');
        const field = parts.pop();
        parts.reduce((item, part) => item[part], this.data)[field] = value;
      }
      if (done) done();
    },
    async callCloud(name, body) {
      this.calls.push({ name, ...structuredClone(body) });
      return responses.shift();
    }
  };
  const load = page.loadScoreResults.bind(page);
  page.loadScoreResults = options => (page.pending = load(options));
  page.filter = (field, index) => {
    page.onResultFilterChange({ ...event({ field, department: page.data.resultFilters.department }),
      detail: { value: String(index) } });
    return page.pending;
  };
  return page;
}

function row(id, score, fields = {}) {
  return {
    id, targetId: id, name: id, department: 'D', identity: 'I', workGroup: 'G', objectiveItems: [],
    expectedScorerCount: 1, submittedScorerCount: score === null ? 0 : 1,
    finalScore: score, hasFinalScore: score !== null, ...fields
  };
}

function overview(rows, activity = people) {
  return {
    status: 'success', activity, overviewRows: rows,
    stats: {
      totalMembers: rows.length, scoredMembers: rows.filter(item => item.hasFinalScore).length,
      recordCount: rows.reduce((n, item) => n + item.submittedScorerCount, 0),
      completedMembers: 1, unknownRatio: { templates: [] }
    }
  };
}

function summary(page, keys) {
  const dashboard = page.data.resultDashboard;
  assert.ok(dashboard);
  assert.deepEqual(dashboard.options, ['summary', ...keys].map(key => copy.tabs[key]));
  assert.equal(dashboard.index, 0);
  assert.equal(dashboard.panel, null);
}

function select(page, key) {
  const index = page.data.resultDashboard.options.indexOf(copy.tabs[key]);
  assert.ok(index >= 0, key);
  const calls = page.calls.length;
  const patches = page.patches.length;
  page.onResultDashboardChange({ detail: { value: String(index) } });
  assert.equal(page.calls.length, calls, '切换统计看板不再读取数据');
  assert.ok(page.patches.slice(patches).flat().every(field => field.split('.')[0] === 'resultDashboard'),
    '只更新看板，不重新传输名单或修改筛选');
  const dashboard = page.data.resultDashboard;
  assert.equal(dashboard.index, index);
  if (index) assert.equal(dashboard.panel.key, key);
  else assert.equal(dashboard.panel, null);
  return dashboard.panel;
}

test('成绩统计覆盖首批 50 项以外的真零分和缺评，切换后保留原排序、翻页和展开的评分名单', async () => {
  const rows = Array.from({ length: 50 }, (_, index) => row('person-' + index, 51));
  rows.push(row('zero', 0), row('missing', null));
  const page = fixture([overview(rows), {
    status: 'success', targetRecordRows: [{ scorerKey: 'x', scorerName: 'X', status: 'pending' }]
  }], { canReadScoreTasks: false });
  await page.loadScoreResults();
  summary(page, ['progress', 'scores', 'records']);
  const data = page.data;
  assert.equal(data.resultOverviewRenderedCount, 50);
  assert.equal(select(page, 'progress').percent, 98.08);
  const scores = select(page, 'scores');
  assert.equal(scores.value, '50');
  assert.deepEqual(scores.counts.map(item => item.value), ['51', '1']);
  assert.equal(select(page, 'records').value, '51');
  page.loadMoreOverviewRows();
  assert.equal(data.resultOverviewRenderedCount, 52);
  await page.openTargetScoreRecords(event({ targetId: 'missing' }));
  assert.equal(data.selectedResultTarget.id, 'missing');
  assert.equal(data.targetRecordRows.length, 1);
  const state = () => [data.resultFilters, data.scoreResultsRaw, data.scoreResultsView, data.resultOverviewRenderedCount,
    data.selectedResultTarget, data.targetRecordRows, page._scoreResultsLoadedKey, page.resultLoadToken];
  const before = structuredClone(state());
  select(page, 'scores');
  select(page, 'summary');
  assert.deepEqual(state(), before);
  await page.loadScoreResults({ reuseExisting: true });
  assert.deepEqual(page.calls.map(call => [call.name, call.dataType]), [
    ['getScoreResults', 'overview'], ['getScoreResults', 'targetRecords']
  ]);
});

test('名次取筛选后的全部成绩，切换排序和追加显示不改名次，同分沿用服务端顺序', async () => {
  const subset = [row('X', 0, { department: 'E' }), row('Xn', -3, { department: 'E' }), row('Xm', null, { department: 'E' })];
  const rows = [row('Z', 98), row('Y1', 90), row('Y2', 90),
    ...Array.from({ length: 50 }, (_, i) => row('A' + i, 55)), ...subset];
  const page = fixture([overview(rows), overview(rows), overview(subset)]);
  const list = () => page._overview.rows;
  const find = id => list().find(person => person.id === id);
  await page.loadScoreResults();
  const ranks = () => ['Z', 'Y1', 'Y2', 'X', 'Xn', 'Xm'].map(id => [find(id).rankTone, find(id).displayRank]);
  const expected = [['gold', 1], ['silver', 2], ['bronze', 3], ['normal', 54], ['normal', 55], ['normal', 0]];
  assert.deepEqual(ranks(), expected);
  await page.filter('sortMode', 1);
  assert.equal(page.calls.length, 1);
  assert.match(list()[0].id, /^A/);
  assert.equal(page.data.scoreResultsView.overviewVisibleRows.some(item => item.rankTone === 'gold'), false);
  assert.deepEqual(ranks(), expected);
  const reset = page.data.resultOverviewScrollTop;
  assert.ok(reset >= 0 && reset < 1);
  page.loadMoreOverviewRows();
  assert.equal(page.data.scoreResultsView.overviewVisibleRows.find(item => item.id === 'Z').rankTone, 'gold');
  page._scoreResultsLoadedAt = 0;
  await page.loadScoreResults({ reuseExisting: true });
  assert.equal(page.data.resultOverviewRenderedCount, rows.length);
  assert.equal(page.data.resultOverviewScrollTop, reset);
  for (const index of [2, 3]) {
    const before = page.data.resultOverviewScrollTop;
    await page.filter('sortMode', index);
    assert.notEqual(page.data.resultOverviewScrollTop, before);
    assert.equal(page.data.resultOverviewRenderedCount, 50);
    assert.deepEqual(ranks(), expected);
  }
  const before = page.data.resultOverviewScrollTop;
  await page.filter('department', page.data.resultFilterOptions.departments.indexOf('E'));
  assert.notEqual(page.data.resultOverviewScrollTop, before);
  assert.equal(find('X').rankTone, 'gold');
  assert.equal(find('Xn').rankTone, 'silver');
  assert.equal(find('Xm').rankDisplay, '—');
  assert.equal(page.calls.length, 3);
  assert.ok(rows.every(item => item.displayRank === undefined));
});

test('773 人只传首批和每次新增的下标，末位详情仍含原始客观分', async () => {
  const original = Array.from({ length: 773 }, (_, i) => row('P' + i, 773 - i));
  original[772].objectiveItems = [{ itemId: 'objective', score: 0 }];
  const page = fixture([overview(original), { status: 'success', targetRecordRows: [] }, completion]);
  const updates = [];
  const setData = page.setData.bind(page);
  page.setData = (values, done) => {
    updates.push(structuredClone(values));
    setData(values, done);
  };
  await page.loadScoreResults();
  const visible = () => page.data.scoreResultsView.overviewVisibleRows;
  assert.equal(visible().length, 50);
  assert.equal(page.data.resultOverviewTotal, 773);
  assert.equal(JSON.stringify(updates).includes('P772'), false);
  for (const index of [1, 2, 3, 0]) {
    updates.length = 0;
    await page.filter('sortMode', index);
    assert.equal(updates.length, 1);
    assert.equal(updates[0].scoreResultsView.overviewVisibleRows.length, 50);
    assert.equal(updates[0].scoreResultsView.overviewRows, undefined);
    assert.equal(updates[0].scoreResultsRaw, undefined);
    assert.equal(updates[0].resultDashboard, undefined);
  }
  updates.length = 0;
  for (let start = 50; start < 773; start += 50) {
    page.loadMoreOverviewRows();
    const end = Math.min(773, start + 50);
    assert.equal(visible().length, end);
    const keys = Object.keys(updates.at(-1)).filter(key => key !== 'resultOverviewRenderedCount');
    assert.deepEqual(keys, Array.from({ length: end - start }, (_, i) =>
      'scoreResultsView.overviewVisibleRows[' + (start + i) + ']'));
  }
  page.loadMoreOverviewRows();
  assert.equal(updates.length, 15);
  assert.equal(page.calls.length, 1);
  assert.deepEqual(visible().map(item => item.id), original.map(item => item.id));
  assert.equal(visible().at(-1).displayRank, 773);
  assert.equal(visible().at(-1).objectiveItems, undefined);
  await page.openTargetScoreRecords(event({ targetId: 'P772' }));
  assert.deepEqual(page.data.selectedResultTarget.objectiveItems, original.at(-1).objectiveItems);
  updates.length = 0;
  await page.filter('viewMode', 1);
  assert.equal(page._overview, null);
  assert.deepEqual(visible(), []);
  assert.equal(JSON.stringify(updates).includes('P772'), false);
  assert.equal(page.data.scoreResultsView.completionBoards.departments.length, 2);
});

test('排序只使用 5 秒内的完整数据，刷新时复用进行中的读取，失效后重查', async t => {
  let now = 100000;
  t.mock.method(Date, 'now', () => now);
  let resolve;
  const delayed = new Promise(done => { resolve = done; });
  const result = score => overview([row('Z', score), row('A', 10)]);
  const page = fixture([result(30), result(40), delayed, result(60), result(70), result(80)]);
  const score = () => page.data.scoreResultsView.overviewVisibleRows.find(item => item.id === 'Z').finalScoreDisplay;
  await page.loadScoreResults();
  now += 4999;
  await page.filter('sortMode', 1);
  assert.equal(page.calls.length, 1);
  now++;
  await page.filter('sortMode', 0);
  assert.equal(score(), '40.000');
  page.reloadScoreResults();
  assert.ok(page.calls.at(-1).nocache);
  const pending = page.filter('sortMode', 1);
  assert.equal(page.calls.length, 3);
  assert.equal(page.data.loadingMap.results, true);
  resolve(result(50));
  await pending;
  assert.equal(page.data.scoreResultsView.overviewVisibleRows[0].id, 'A');
  assert.equal(score(), '50.000');
  page.invalidateScoreResultsCache();
  await page.filter('sortMode', 0);
  assert.equal(score(), '60.000');
  page._authorizationReadGeneration = 2;
  await page.filter('sortMode', 1);
  assert.equal(score(), '70.000');
  page.data.systemConfig.timezone = 0;
  await page.filter('sortMode', 0);
  assert.equal(score(), '80.000');
  assert.equal(page.calls.length, 6);
});

test('请求期间权限更新或已收到数据变更通知，不回写旧分数或复用旧名单', async () => {
  let resolve;
  const delayed = new Promise(done => { resolve = done; });
  const page = fixture([delayed, overview([row('new', 90)]), { status: 'results_changed', statusCode: 409 },
    overview([row('newest', 99)])]);
  const loading = page.loadScoreResults();
  page.invalidateScoreResultsCache();
  resolve(overview([row('old', 1)]));
  await loading;
  assert.deepEqual(page.data.scoreResultsView.overviewVisibleRows, []);
  await page.loadScoreResults();
  await page.openTargetScoreRecords(event({ targetId: 'new' }));
  assert.equal(page.data.targetRecordError, copy.resultChanged());
  await page.filter('sortMode', 1);
  assert.equal(page.calls.length, 4);
  assert.equal(page.data.selectedResultTarget, null);
  assert.equal(page.data.scoreResultsView.overviewVisibleRows[0].id, 'newest');
  page.data.canReadScoreResults = false;
  await page.filter('sortMode', 0);
  assert.equal(page.calls.length, 4);
  assert.equal(page._overview, null);
  assert.deepEqual(page.data.scoreResultsView.overviewVisibleRows, []);
});

test('旧名单后台刷新时切换排序，失败后不把旧名单标成新顺序，重试仍按新选择展示', async t => {
  let resolve;
  const notices = [];
  t.mock.method(appToast, 'showToast', options => notices.push(options.title));
  const first = overview([row('Z', 90), row('A', 70)]);
  const page = fixture([first, new Promise(done => { resolve = done; }), first]);
  await page.loadScoreResults();
  page._scoreResultsLoadedAt = 0;
  const reading = page.loadScoreResults({ reuseExisting: true });
  assert.equal(page.data.loadingMap.results, false);
  page.filter('sortMode', 1);
  assert.equal(page.calls.length, 2);
  assert.equal(page.data.loadingMap.results, true);
  resolve({ status: 'unavailable' });
  await reading;
  assert.deepEqual(page.data.scoreResultsView.overviewVisibleRows, []);
  assert.equal(page.data.loadingMap.results, false);
  assert.equal(notices.length, 1);
  page.reloadScoreResults();
  await page.pending;
  assert.deepEqual(page.data.scoreResultsView.overviewVisibleRows.map(item => item.id), ['A', 'Z']);
});

test('结果仅返回一页时仍能查看成绩，但不能用一页的顺序冒充总名次', async () => {
  const result = overview([row('Z', 98)]);
  result.stats.unknownRatio.templates = [{ templateId: 't', unknownCount: 1, unknownEligibleCount: 4 }];
  const page = fixture([{ ...result, pagination: { total: 2, hasMore: true, offset: 0 } },
    { ...result, pagination: { total: 2, hasMore: false, offset: 1 } }]);
  for (let i = 0; i < 2; i++) {
    if (i === 0) await page.loadScoreResults();
    else await page.filter('sortMode', 1);
    assert.equal(page.calls.length, i + 1);
    const current = page.data.scoreResultsView.overviewVisibleRows[0];
    assert.equal(current.finalScoreDisplay, '98.000');
    assert.equal(current.rankDisplay, '—');
    assert.equal(current.rankTone, 'normal');
    assert.equal(page.data.resultDashboard, null, '不从一页的结果推算全体明细和不了解比例');
  }
});

test('同名职能组按所属部门筛选，看板、排序和原导出沿用同一批结果及条件', async t => {
  t.mock.method(appToast, 'showToast', () => {});
  const other = row('A', 0, { department: 'E' });
  const page = fixture([overview([row('B', 60), other]), overview([other]), { status: 'unavailable' }],
    { canExportScoreResults: true });
  await page.loadScoreResults();
  assert.equal(select(page, 'scores').value, '30');
  const group = page.data.resultFilterOptions.workGroups.findIndex(item => item.departmentName === 'E');
  assert.ok(group > 0);
  await page.filter('workGroup', group);
  assert.equal(page.data.resultDashboard.scope, copy.scope);
  assert.equal(page.data.resultDashboard.panel.key, 'scores');
  assert.equal(page.data.resultDashboard.panel.value, '0');
  assert.deepEqual(page.data.scoreResultsView.overviewVisibleRows.map(item => item.id), ['A']);
  assert.equal(select(page, 'scores').value, '0');
  await page.filter('sortMode', 1);
  assert.equal(page.data.resultDashboard.panel.key, 'scores');
  assert.equal(page.data.resultFilters.sortMode, 'name_asc');
  select(page, 'progress');
  await page._doExportScoreResults('overview', 'csv');
  assert.deepEqual(page.calls.map(call => call.name), [
    'getScoreResults', 'getScoreResults', 'exportScoreResults'
  ]);
  const filters = page.calls[1].filters;
  assert.equal(filters.workGroup, 'G');
  assert.equal(filters.department, 'E');
  assert.deepEqual(page.calls[2].filters, filters);
  assert.equal(page.calls[2].reportType, 'overview');
  assert.equal(page.calls[2].exportEncoding, 'csv-utf8-bom');
});

test('两处评分导出按返回扩展名保存，CSV 只编码一次，旧服务的 Excel 保留原字节', async t => {
  const { buildScoringExport } = require('../src/modules/scoring/utils/scoreExport');
  const table = [{ label: '姓名', key: 'name' }, { label: '分值', key: 'score' }];
  const csv = await buildScoringExport('Result', table, [{ name: '张,甲', score: 0 }], {
    format: 'csv', exportEncoding: 'csv-utf8-bom'
  });
  const legacy = { extension: 'xlsx', fileContent: 'UEsDBAo=' };
  const expected = Buffer.from('\uFEFF姓名,分值\r\n"张,甲",0', 'utf8').toString('base64');
  const replies = [csv, legacy, csv, legacy].map(file => ({ ...file, status: 'success', fileName: 'Result' }));
  const writes = [], shares = [];
  t.mock.method(appToast, 'showActionSheet', async () => ({ tapIndex: 0 }));
  const results = fixture(replies, { canExportScoreResults: true });
  const originals = { wx: global.wx, Buffer: global.Buffer, atob: global.atob, btoa: global.btoa };
  let tasks;
  try {
    global.wx = {
      ...originals.wx, env: { USER_DATA_PATH: '/local' },
      getFileSystemManager: () => ({ writeFile(options) { writes.push(options); options.success(); } }),
      shareFileMessage(options) { shares.push(options.fileName); options.success(); }
    };
    global.Behavior = definition => definition;
    global.Page = definition => {
      tasks = { ...definition, data: { ...definition.data, activityId: 'a' },
        calls: results.calls, callCloud: results.callCloud, setData(values) { Object.assign(this.data, values); } };
    };
    require('../../miniprogram/subpackages/scoring/pages/scorerTasks/scorerTasks');
    global.Buffer = global.atob = global.btoa = undefined;
    await results._doExportScoreResults('overview', 'csv');
    await results._doExportScoreResults('detail', 'csv');
    replies.unshift({ status: 'success', scorers: [{ scorerKey: 's', scorerName: 'A', pendingCount: 1, expectedCount: 1 }] });
    await tasks.loadData();
    assert.equal(tasks.data.tasksReady, true);
    await tasks._doExportCurrentView('detail', 'csv');
    await tasks._doExportCurrentView('summary', 'excel');
    await new Promise(resolve => setImmediate(resolve));
  } finally {
    Object.assign(global, originals);
    delete global.Behavior;
    delete global.Page;
  }
  assert.equal(results.calls[2].name, 'getScorerTaskStatus');
  assert.deepEqual(results.calls.filter(row => row.name !== 'getScorerTaskStatus').map(row => row.exportEncoding),
    ['csv-utf8-bom', 'csv-utf8-bom', 'csv-utf8-bom', 'xlsx-numeric']);
  assert.deepEqual(writes.map(file => file.data), [expected, legacy.fileContent, expected, legacy.fileContent]);
  assert(writes.every(file => file.encoding === 'base64'));
  assert.deepEqual(shares, ['Result.csv', 'Result.xlsx', 'Result.csv', 'Result.xlsx']);
});

const completion = {
  status: 'success', activity: people, stats: { totalMembers: 4, completedMembers: 2 },
  completionBoards: { departments: [
    { groupName: 'D', memberCount: 3, completedCount: 1, expectedTotal: 6, submittedTotal: 3 },
    { groupName: 'E', memberCount: 1, completedCount: 1, expectedTotal: 2, submittedTotal: 2 }
  ] }
};

test('切换活动与视图时回到概览，客观录入、评分岗位、评分任务使用各自的统计范围', async () => {
  const objective = row('object', null, {
    targetKind: 'object', groupName: 'X', expectedScorerCount: 0, objectiveItems: [{ score: 0 }, { score: null }]
  });
  const page = fixture([overview([row('person', 50)]), overview([objective], objects),
    { ...completion, activity: objects }, overview([objective], objects)]);
  await page.loadScoreResults();
  select(page, 'records');
  const change = page.selectManagedActivity({ detail: { activityId: objects.id } });
  assert.equal(page.data.resultDashboard, null);
  await change;
  summary(page, ['scores', 'objective']);
  assert.equal(select(page, 'objective').percent, 50);
  const switching = page.filter('viewMode', 1);
  assert.equal(page.data.resultDashboard, null);
  await switching;
  summary(page, ['scorers', 'tasks', 'comparison']);
  for (const [key, percent] of [['scorers', 50], ['tasks', 62.5]]) {
    const panel = select(page, key);
    assert.equal(panel.percent, percent);
    assert.match(panel.bars[0].fill, /linear-gradient\(90deg, hsl\(216,/);
    assert.doesNotMatch(panel.colors.end, /hsl\(216,/);
  }
  await page.filter('viewMode', 0);
  summary(page, ['scores', 'objective']);
  assert.deepEqual(page.calls.map(call => [call.activityId, call.dataType]), [
    ['people', 'overview'], ['objects', 'overview'], ['objects', 'completion'], ['objects', 'overview']
  ]);
});

test('只有任务权限时不能读取成绩，展开部门后切换看板不重复查询或收起名单', async () => {
  const page = fixture([completion, {
    status: 'success', scorerCompletionRows: [{ scorerKey: 'x', department: 'D', expectedCount: 2, submittedCount: 1 }]
  }], { canReadScoreResults: false });
  await page.loadScoreResults();
  assert.equal(page.calls.length, 0);
  page.data.resultViewOptions = page.data.resultViewOptions.filter(item => item.value === 'completion');
  page.data.resultFilters.viewMode = 'completion';
  await page.loadScoreResults();
  summary(page, ['scorers', 'tasks', 'comparison']);
  const comparison = select(page, 'comparison');
  assert.equal(comparison.chart.key, 'scorers');
  assert.deepEqual(comparison.chart.rows.map(entry => entry.label), ['E', 'D']);
  page.onComparisonChange({ ...event({ field: 'metric' }), detail: { value: 1 } });
  assert.equal(page.data.resultDashboard.panel.chart.key, 'tasks');
  assert.deepEqual(page.data.resultDashboard.panel.chart.rows.map(entry => entry.value), ['100%', '50%']);
  assert.equal(page.calls.length, 1);
  await page.toggleDepartmentScorers(event({ groupName: 'D' }));
  select(page, 'tasks');
  assert.equal(page.data.selectedCompletionDepartment, 'D');
  assert.equal(page.data.departmentScorerRows[0].pendingCount, 1);
  assert.deepEqual(page.calls.map(call => [call.dataType, call.departmentName]), [
    ['completion', undefined], ['completion', 'D']
  ]);
});

const render = () => new Promise(resolve => setImmediate(resolve));

test('切换姓名排序后暂离页签，返回重读有效数据，迟到的旧结果和二次切换不影响排序', async () => {
  let finish;
  const delayed = new Promise(resolve => { finish = resolve; });
  const rows = overview([row('Z', 95), row('A', 78)]);
  const list = { status: 'success', list: [people], currentActivityId: people.id };
  const page = fixture([rows, delayed, list, list, rows, list, list]);
  await page.loadScoreResults();
  page.invalidateScoreResultsCache();
  const pending = page.filter('sortMode', 1);
  const switchAwayAndReturn = async () => {
    page.switchTab(event({ tab: 'activities' }));
    await render();
    page.switchTab(event({ tab: 'results' }));
    await render();
  };
  assert.ok(page.data.loadingMap.results);
  await switchAwayAndReturn();
  finish(overview([row('old', 99)]));
  await pending;
  assert.ok(page.data.resultDashboard);
  assert.equal(page.data.resultFilters.sortMode, 'name_asc');
  assert.deepEqual(page.data.scoreResultsView.overviewVisibleRows.map(item => item.name), ['A', 'Z']);
  assert.equal(page.data.loadingMap.results, false);
  await switchAwayAndReturn();
  assert.equal(page.calls.filter(call => call.name === 'getScoreResults').length, 3);
  assert.ok(page.data.resultDashboard);
  assert.ok(page.data.resultFilterOptions.departments.includes('D'));
});

test('对象活动暂离后保留完成情况和可见部门筛选，授权减少时清掉被隐藏的筛选', async t => {
  const capabilities = ['scoring.results.read', 'scoring.tasks.read', 'scoring.tasks.export', 'scoring.results.export'];
  const original = global.getCurrentPages;
  t.after(() => {
    if (original) global.getCurrentPages = original;
    else delete global.getCurrentPages;
  });
  global.getCurrentPages = () => [{ takeManagementAccess: () => ({ mode: 'enforced', grantedCapabilities: capabilities }) }];
  t.mock.method(appToast, 'showToast', () => {});
  const list = { status: 'success', list: [objects], currentActivityId: objects.id };
  const objectRows = overview([row('t', 90, { targetKind: 'object', groupName: 'G' })], objects);
  const tasks = { ...completion, activity: objects };
  const filtered = { ...tasks, completionBoards: { departments: [tasks.completionBoards.departments[1]] } };
  const page = fixture([list, objectRows, tasks, filtered, list, filtered, { status: 'error' }, list, objectRows], {
    embeddedWorkbench: true, currentActivityId: objects.id, currentActivityTargetKind: 'object', resultTargetKind: 'object',
    departmentList: [{ id: 'd', name: 'D' }, { id: 'e', name: 'E' }]
  });
  page._subApp = 'scoring';
  page.bindDialogKeyboard = page.unbindDialogKeyboard = () => {};
  await page.workbenchShow();
  const data = page.data;
  const all = data.resultFilters.department;
  await page.filter('viewMode', 1);
  await page.filter('department', data.resultFilterOptions.departments.indexOf('E'));
  page.workbenchHide();
  await page.workbenchShow();
  assert.equal(data.resultFilters.viewMode, 'completion');
  assert.equal(data.resultFilters.department, 'E');
  assert.ok(data.resultFilterOptions.departments.includes('E'));
  assert.equal(page.calls.at(-1).dataType, 'completion');
  await page._doExportScoreResults('completion', 'csv');
  assert.equal(page.calls.at(-1).name, 'exportScoreResults');
  assert.equal(page.calls.at(-1).filters.department, 'E');
  page.workbenchHide();
  capabilities.splice(1, 2);
  await page.workbenchShow();
  assert.equal(data.canReadScoreTasks, false);
  assert.equal(data.resultFilters.viewMode, 'overview');
  assert.equal(data.resultFilters.department, all);
  assert.equal(page.calls.at(-1).dataType, 'overview');
  assert.equal(page.calls.at(-1).filters.department, all);
});

test('无独立目录时重新读取授权范围，保留有效职能组，被移除后直接复用剩余名单', async t => {
  t.mock.method(appToast, 'showToast', () => {});
  const first = row('d', 80);
  const next = row('e', 90, { department: 'E' });
  const both = overview([first, next]);
  const single = overview([next]);
  const page = fixture([both, single, both, single, { status: 'error' }, overview([first])], { canExportScoreResults: true });
  const data = page.data;
  const all = data.resultFilters.department;
  await page.loadScoreResults();
  await page.filter('workGroup', data.resultFilterOptions.workGroups.findIndex(item => item.departmentName === 'E'));
  const resume = async () => {
    page.clearScoreResultsState(null, { keepFilters: true });
    page._pageVisibilityGeneration++;
    await page.loadScoreResults();
  };
  await resume();
  assert.deepEqual(data.resultFilterOptions.departments, [all, 'D', 'E']);
  assert.equal(data.resultFilters.department, 'E');
  assert.equal(data.resultFilters.workGroup, 'G');
  assert.deepEqual(data.scoreResultsView.overviewVisibleRows.map(item => item.id), ['e']);
  await page._doExportScoreResults('overview', 'csv');
  assert.equal(page.calls.at(-1).name, 'exportScoreResults');
  assert.deepEqual(page.calls.at(-1).filters, page.calls[1].filters);
  await resume();
  assert.equal(page.calls.length, 6);
  assert.equal(data.resultFilters.department, all);
  assert.equal(data.resultFilters.workGroup, all);
  assert.deepEqual(data.resultFilterOptions.departments, [all, 'D']);
  assert.deepEqual(data.scoreResultsView.overviewVisibleRows.map(item => item.id), ['d']);
});

test('后台返回补读候选时再次离开，迟到的目录不能发起第二次读取或写回内容', async () => {
  let finish;
  const delayed = new Promise(resolve => { finish = resolve; });
  const page = fixture([delayed]);
  page.data.resultFilters.department = 'D';
  const pending = page.loadScoreResults();
  assert.ok(page.data.loadingMap.results);
  page.clearScoreResultsState(null, { keepFilters: true });
  page._pageVisibilityGeneration++;
  finish(overview([row('d', 80)]));
  await pending;
  assert.equal(page.calls.length, 1);
  assert.equal(page.data.loadingMap.results, false);
  assert.equal(page.data.resultDashboard, null);
  assert.equal(page._resultChoices, null);
});

function completionForScorer(done) {
  return {
    status: 'success', activity: people, stats: { totalMembers: 1, completedMembers: done },
    scorerCompletionRows: [{ scorerKey: 's', scorerName: 'S', department: 'D', identity: 'I', workGroup: 'G',
      expectedCount: 1, submittedCount: done, pendingCount: 1 - done }],
    completionBoards: { departments: [{ groupName: 'D', memberCount: 1, completedCount: done, expectedTotal: 1, submittedTotal: done }] }
  };
}

const targetTasks = recordId => ({ status: 'success', scorerTargetRows: [
  { targetId: 't', targetName: 'T', status: recordId ? 'submitted' : 'pending', recordId }
] });
const records = recordId => ({ status: 'success', targetRecordRows: [
  { scorerKey: 's', scorerName: 'S', status: recordId ? 'completed' : 'pending', recordId }
] });
const detail = { status: 'success', recordDetail: {
  recordId: 'r', scorer: { name: 'S' }, target: { name: 'T' },
  templates: [{ templateId: 'a', questions: [{ questionIndex: 1, score: 10 }] }]
} };
const revoke = { detail: { id: 'r' } };

async function recordFixture(t, view, responses) {
  const board = view === 'completion';
  const initial = board ? [completionForScorer(1), completionForScorer(1), targetTasks('r')]
    : [overview([row('t', 10)]), records('r')];
  const page = fixture([...initial, detail, ...responses], { canRevokeScoreRecords: true });
  const dialogs = [];
  t.mock.method(appToast, 'showModal', options => {
    dialogs.push(options);
    if (options.success) options.success({ confirm: true });
  });
  t.mock.method(appToast, 'showToast', () => {});
  if (board) {
    await page.filter('viewMode', 1);
    await page.toggleDepartmentScorers(event({ groupName: 'D' }));
    await page.openScorerTargetPopup(event({ scorerKey: 's' }));
    await page.openScorerTargetRecordDetail(event({ recordId: 'r' }));
  } else {
    await page.loadScoreResults();
    await page.openTargetScoreRecords(event({ targetId: 't' }));
    await page.openScoreRecordDetail(event({ recordId: 'r' }));
  }
  assert.equal(page.data.recordDetail.recordId, 'r');
  return { page, dialogs };
}

test('从完成情况撤销后保留部门和弹窗，只重读一次主看板及一次任务，不再打开已撤销的问卷', async t => {
  const { page } = await recordFixture(t, 'completion', [{ status: 'success' }, completionForScorer(0), targetTasks('')]);
  await Promise.all([page.revokeScoreRecord(revoke), page.revokeScoreRecord(revoke)]);
  const data = page.data;
  assert.equal(data.scoreResultsView.completionBoards.departments[0].completionText, '0/1');
  assert.equal(data.selectedCompletionDepartment, 'D');
  assert.equal(data.departmentScorerRows[0].completionText, '0/1');
  assert.equal(data.scorerTargetPopupVisible, true);
  assert.equal(data.scorerTargetPopupRows[0].status, 'pending');
  assert.equal(data.scorerTargetPopupRows[0].recordId, '');
  assert.equal(data.recordDetailPopupVisible, false);
  await page.openScorerTargetRecordDetail(event({ recordId: 'r' }));
  assert.deepEqual(page.calls[4], { name: 'revokeScoreRecord', recordId: 'r' });
  assert.deepEqual(page.calls.slice(5).map(item => item.dataType), ['completion', 'scorerTargets']);
});

test('撤销成功而任务仍返回旧记录，关闭失效弹窗并说明刷新失败，重试可查看新提交', async t => {
  const { page, dialogs } = await recordFixture(t, 'completion', [
    { status: 'success' }, completionForScorer(0), targetTasks('r'), targetTasks('new')
  ]);
  await page.revokeScoreRecord(revoke);
  assert.equal(page.data.scorerTargetPopupVisible, false);
  assert.deepEqual(page.data.scorerTargetPopupRows, []);
  assert.equal(page.data.departmentScorerRows[0].completionText, '0/1');
  assert.equal(dialogs[1].title, resultCopy.copy_d08849e510);
  assert.equal(dialogs[1].content, resultCopy.copy_e52119b17e);
  await page.openScorerTargetPopup(event({ scorerKey: 's' }));
  assert.equal(page.data.scorerTargetPopupRows[0].recordId, 'new');
});

test('从被评人撤销后主看板读取失败，不用先前的人员和成绩重新打开明细', async t => {
  const { page, dialogs } = await recordFixture(t, 'overview', [{ status: 'success' }, { status: 'error' }]);
  await page.revokeScoreRecord(revoke);
  assert.equal(page.data.selectedResultTarget, null);
  assert.equal(page.data.resultDashboard, null);
  assert.deepEqual(page.data.targetRecordRows, []);
  assert.equal(page.calls.at(-1).dataType, 'overview');
  assert.equal(dialogs[1].title, resultCopy.copy_d08849e510);
  assert.equal(dialogs[1].content, resultCopy.copy_c59ab1ce4a);
});

test('撤销后读回期间主动关闭部门，不再次展开评分人弹窗', async t => {
  let finish;
  const delayed = new Promise(resolve => { finish = resolve; });
  const { page } = await recordFixture(t, 'completion', [{ status: 'success' }, delayed]);
  const pending = page.revokeScoreRecord(revoke);
  await render();
  assert.equal(page.data.scorerTargetPopupLoading, true);
  assert.deepEqual(page.data.scorerTargetPopupRows, []);
  page.closeDepartmentScorers();
  finish(completionForScorer(0));
  await pending;
  assert.equal(page.calls.length, 6);
  assert.equal(page.data.selectedCompletionDepartment, '');
  assert.equal(page.data.scorerTargetPopupVisible, false);
  assert.equal(page.data.scoreResultsView.completionBoards.departments[0].completionText, '0/1');
});

test('从被评人撤销后刷新评分名单，不把同时重交的有效记录改为待评', async t => {
  const { page } = await recordFixture(t, 'overview', [{ status: 'success' }, overview([row('t', 85)]), records('new')]);
  await page.revokeScoreRecord(revoke);
  assert.equal(page.data.selectedResultTarget.finalScore, 85);
  assert.equal(page.data.targetRecordRows[0].recordId, 'new');
  assert.equal(page.data.targetRecordRows[0].canViewDetail, true);
});

test('清空结果后迟到的请求不能恢复看板，空目录不沿用前一次统计', async () => {
  let resolve;
  const late = new Promise(done => { resolve = done; });
  const page = fixture([overview([row('A', 42)]), late, overview([])]);
  await page.loadScoreResults();
  select(page, 'scores');
  const request = page.loadScoreResults({ nocache: true });
  page.clearScoreResultsState();
  assert.equal(page.data.resultDashboard, null);
  page.onResultDashboardChange({ detail: { value: 1 } });
  assert.equal(page.data.resultDashboard, null);
  resolve(overview([row('old', 99)]));
  await request;
  assert.equal(page.data.resultDashboard, null);
  assert.deepEqual(page.data.scoreResultsView.overviewVisibleRows, []);
  assert.equal(page._overview, null);
  await page.loadScoreResults();
  assert.equal(page.data.resultDashboard, null);
  assert.equal(page.data.resultOverviewTotal, 0);
  assert.equal(page.calls.length, 3);
});

test('不了解按题次合并，切换不额外读取或重发名单，筛选后保留有效页签，缺少数据时回概览', async () => {
  const first = row('A', 82, { objectiveItems: [{ score: 1 }] });
  const second = row('B', 63, { department: 'E' });
  const all = overview([first, second]);
  const group = { templateId: 't', templateName: 'T', unknownCount: 1, unknownEligibleCount: 4 };
  all.stats.unknownRatio.templates = [group, { ...group, unknownCount: 2, unknownEligibleCount: 6 }];
  const next = overview([second]);
  next.stats.unknownRatio.templates = [group];
  const page = fixture([all, next, overview([second]), next]);
  await page.loadScoreResults();
  summary(page, ['progress', 'scores', 'records', 'objective', 'unknown', 'comparison']);
  assert.equal(page.data.scoreResultsRaw.stats.unknownRatio, undefined);
  const panel = select(page, 'unknown');
  assert.equal(panel.value, '30%');
  assert.equal(panel.templateCount, 1);
  assert.equal(panel.headline, 'T');
  assert.deepEqual(panel.metrics.map(item => item.value), ['3', '10']);
  assert.deepEqual(panel.details, []);
  assert.equal(page.calls.length, 1);
  await page.filter('department', page.data.resultFilterOptions.departments.indexOf('E'));
  assert.equal(page.data.resultDashboard.scope, copy.scope);
  assert.equal(page.data.resultDashboard.panel.key, 'unknown');
  assert.equal(page.data.resultDashboard.panel.value, '25%');
  await page.loadScoreResults({ nocache: true });
  summary(page, ['progress', 'scores', 'records']);
  await page.loadScoreResults({ nocache: true });
  summary(page, ['progress', 'scores', 'records', 'unknown']);
  assert.equal(page.calls.length, 4);
});

test('同一活动刷新期间忽略点击，刷新后按看板内容匹配新位置，已消失的选项回到概览', async () => {
  const mixed = overview([row('A', 82, { objectiveItems: [{ score: 1 }] })]);
  const objective = overview([row('A', null, {
    expectedScorerCount: 0, submittedScorerCount: 0, objectiveItems: [{ score: 0 }, { score: null }]
  })]);
  const page = fixture([mixed, objective, overview([row('A', 60)])]);
  await page.loadScoreResults();
  summary(page, ['progress', 'scores', 'records', 'objective']);
  assert.equal(select(page, 'objective').percent, 100);
  const refresh = page.loadScoreResults({ nocache: true });
  page.onResultDashboardChange({ detail: { value: 1 } });
  await refresh;
  const dashboard = page.data.resultDashboard;
  assert.equal(dashboard.index, 2);
  assert.equal(dashboard.panel.key, 'objective');
  assert.equal(dashboard.panel.percent, 50);
  const patches = page.patches.length;
  for (const value of [2, -1, 1.5, 3, 'unknown']) page.onResultDashboardChange({ detail: { value } });
  assert.equal(page.patches.length, patches);
  await page.loadScoreResults({ nocache: true });
  summary(page, ['progress', 'scores', 'records']);
  assert.equal(page.calls.length, 3);
});

test('旧管理入口只转交原页签，汇总与名单数量不一致时仍可查看原有成绩', async () => {
  const redirects = [];
  let legacy;
  global.Page = definition => { legacy = definition; };
  global.wx.setNavigationBarTitle = () => {};
  global.wx.redirectTo = options => redirects.push(options.url);
  try {
    require('../../miniprogram/subpackages/scoring/pages/admin/admin');
    legacy.onLoad({ subApp: 'scoring', tab: 'results', resultDashboard: 'scores' });
  } finally {
    delete global.Page;
    delete global.wx.setNavigationBarTitle;
    delete global.wx.redirectTo;
  }
  assert.deepEqual(redirects, ['/subpackages/workspace/pages/admin/admin?subApp=scoring&tab=results']);
  const response = overview([row('A', 70)]);
  response.stats.totalMembers = 2;
  const page = fixture([response]);
  await page.loadScoreResults();
  assert.equal(page.data.resultDashboard, null);
  assert.equal(page.data.scoreResultsRaw.stats.totalMembers, 2);
  assert.equal(page.data.scoreResultsView.overviewVisibleRows[0].finalScoreDisplay, '70.000');
  assert.equal(page.calls.length, 1);
});
