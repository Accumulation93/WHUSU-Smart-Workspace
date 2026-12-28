'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');
const copy = require('../../shared/locales/zh-CN/scoreDashboard');
const appToast = require('../../miniprogram/utils/appToast');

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
        const parts = key.split('.');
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

test('同名职能组按所属部门筛选，看板、排序和原导出沿用同一批结果及条件', async t => {
  t.mock.method(appToast, 'showToast', () => {});
  const other = row('A', 0, { department: 'E' });
  const page = fixture([overview([row('B', 60), other]), overview([other]), overview([other]), { status: 'unavailable' }],
    { canExportScoreResults: true });
  await page.loadScoreResults();
  assert.equal(select(page, 'scores').value, '30');
  const group = page.data.resultFilterOptions.workGroups.findIndex(item => item.departmentName === 'E');
  assert.ok(group > 0);
  await page.filter('workGroup', group);
  assert.equal(page.data.resultDashboard.scope, copy.scope);
  assert.equal(page.data.resultDashboard.panel.key, 'scores');
  assert.equal(page.data.resultDashboard.panel.value, '0');
  assert.deepEqual(page.data.scoreResultsView.overviewRows.map(item => item.id), ['A']);
  assert.equal(select(page, 'scores').value, '0');
  await page.filter('sortMode', 1);
  assert.equal(page.data.resultDashboard.panel.key, 'scores');
  assert.equal(page.data.resultFilters.sortMode, 'name_asc');
  select(page, 'progress');
  await page._doExportScoreResults('overview', 'csv');
  assert.deepEqual(page.calls.map(call => call.name), [
    'getScoreResults', 'getScoreResults', 'getScoreResults', 'exportScoreResults'
  ]);
  const filters = page.calls[1].filters;
  assert.equal(filters.workGroup, 'G');
  assert.equal(filters.department, 'E');
  assert.deepEqual(page.calls[2].filters, filters);
  assert.deepEqual(page.calls[3].filters, filters);
  assert.equal(page.calls[3].reportType, 'overview');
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
  assert.equal(select(page, 'scorers').percent, 50);
  assert.equal(select(page, 'tasks').percent, 62.5);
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
  assert.deepEqual(page.data.scoreResultsView.overviewRows, []);
  await page.loadScoreResults();
  assert.equal(page.data.resultDashboard, null);
  assert.equal(page.data.resultOverviewTotal, 0);
  assert.equal(page.calls.length, 3);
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
  assert.equal(page.data.scoreResultsView.overviewRows[0].finalScoreDisplay, '70.000');
  assert.equal(page.calls.length, 1);
});
