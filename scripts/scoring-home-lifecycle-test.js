const assert = require('node:assert/strict');
const path = require('node:path');
const { walkElements } = require('./lib/wxmlElements');

const storage = {};
const calls = [];
const toasts = [];
let pendingTargets = null;
let failPublication = false;
let publicationResponse = null;
let designatedRows = [];
let designationOptions = [];
let rejectedDesignation;
const designationWrites = [];
const snapshot = {
  token: 'token-user',
  role: 'user',
  contextId: 'ctx-user-43',
  orgId: 'org-43',
  orgName: '第四十三届学生会',
  version: 1
};

global.wx = {
  getStorageSync(key) { return storage[key]; },
  setStorageSync(key, value) { storage[key] = value; },
  setNavigationBarTitle() {},
  showToast(options) { toasts.push(options.title); },
  pageScrollTo() {},
  redirectTo() {}
};

let pageDefinition = null;
let meritOverride;
let pendingDesignation;
global.Page = function(definition) { pageDefinition = definition; };

const root = path.resolve(__dirname, '..');
const apiPath = path.join(root, 'miniprogram', 'utils', 'api.js');
const orgSessionPath = path.join(root, 'miniprogram', 'utils', 'orgSession.js');
const authContextPath = path.join(root, 'miniprogram', 'utils', 'authContext.js');
const navigationPath = path.join(root, 'miniprogram', 'utils', 'trustedNavigation.js');

function respond(options, result) {
  if (typeof options.success === 'function') options.success({ result });
  if (typeof options.complete === 'function') options.complete({ result });
  return Promise.resolve(result);
}

require.cache[apiPath] = {
  id: apiPath,
  filename: apiPath,
  loaded: true,
  exports: {
    getErrorText(error, fallback) { return (error && error.message) || fallback; },
    formatAuditTime(value) { return value; },
    callFunction(options) {
      calls.push(options.name);
      if (options.name === 'listAccessibleScoreActivities') {
        return respond(options, { status: 'success', list: [{ id: 'activity-1', name: '年度考核', isCurrent: true, isPaused: false, targetKind: 'person' }] });
      }
      if (options.name === 'getRateTargets') {
        if (pendingTargets) {
          pendingTargets.options = options;
          return undefined;
        }
        return respond(options, {
          status: 'success',
          targets: [{ id: 'assignment-target', name: '测试成员', identity: '成员', scoreStatus: 'pending' }]
        });
      }
      if (options.name === 'getCurrentScoreActivity') {
        return respond(options, { status: 'success', activity: { id: 'activity-1', name: '年度考核', isPaused: false } });
      }
      if (options.name === 'getLatestPublishedScoreActivity') {
        return respond(options, { status: 'success', activity: { id: 'activity-1', name: '年度考核' } });
      }
      if (options.name === 'getPublicResults') {
        if (publicationResponse) return publicationResponse(options.data);
        if (failPublication) {
          if (typeof options.fail === 'function') options.fail(new Error('temporary'));
          return undefined;
        }
        return respond(options, { status: 'success', groups: [], results: [] });
      }
      if (options.name === 'getPublicMeritList') {
        if (meritOverride) return respond(options, meritOverride);
        if (failPublication) {
          if (typeof options.fail === 'function') options.fail(new Error('temporary'));
          return undefined;
        }
        return respond(options, {
          status: 'success',
          canDesignate: true,
          canViewMeritList: true,
          meritList: designatedRows,
          clauses: designationOptions.length ? [{ id: 'merit-clause', ruleId: 'merit-rule', targetIdentityId: 'target', quotaLimit: 2, requireExactQuota: true }] : [],
          designationCandidates: designationOptions,
          publicationId: 'publication-1'
        });
      }
      if (options.name === 'submitMeritListDesignations') {
        designationWrites.push(options.data);
        if (pendingDesignation) return pendingDesignation;
        if (rejectedDesignation) return Promise.reject(rejectedDesignation);
        designatedRows = designatedRows.filter(row => options.data.designationAssignmentIds.includes(row.assignmentId));
        return respond(options, { status: 'success' });
      }
      return respond(options, { status: 'success' });
    }
  }
};

let consumed = false;
require.cache[orgSessionPath] = {
  id: orgSessionPath,
  filename: orgSessionPath,
  loaded: true,
  exports: {
    getSnapshot() { return Object.assign({}, snapshot); },
    consume() {
      const result = { changed: false, snapshot: Object.assign({}, snapshot) };
      consumed = true;
      return result;
    },
    invalidateRequests() {},
    beginRequest(page, channel) { return { channel, snapshot: Object.assign({}, snapshot) }; },
    isRequestCurrent() { return true; },
    isCurrent() { return true; }
  }
};

require.cache[authContextPath] = {
  id: authContextPath,
  filename: authContextPath,
  loaded: true,
  exports: {
    getRuntimeProfile() {
      return {
        id: 'hr-user',
        contextId: snapshot.contextId,
        organizationId: snapshot.orgId,
        name: '评分人',
        identity: '部长',
        departmentId: 'department-1',
        identityId: 'identity-1'
      };
    },
    getActiveWorkContext() {
      return { contextId: snapshot.contextId, organizationId: snapshot.orgId, role: 'user' };
    },
    refreshCatalog() { return Promise.resolve({ status: 'success' }); },
    normalizeProfile(value) { return value; },
    updateRuntimeProfile(role, value) { return value; }
  }
};

require.cache[navigationPath] = {
  id: navigationPath,
  filename: navigationPath,
  loaded: true,
  exports: { navigateToTrustedRoute() {} }
};

require('../miniprogram/utils/appToast').showToast = global.wx.showToast;
require(path.join(root, 'miniprogram', 'subpackages', 'workspace', 'pages', 'home', 'home.js'));
assert(pageDefinition, '评分工作台页面应完成注册');

const homeConfig = require('../miniprogram/subpackages/workspace/pages/home/home.json');
assert.ok(homeConfig.usingComponents['admin-workbench'], '管理组件仍须注册');
assert.equal(homeConfig.componentPlaceholder['admin-workbench'], 'view', '首页首次打开不应同步加载整个管理组件');
const managementPage = createPage();
managementPage.data.activeTab = 'management';
let reached = 0;
for (const component of [null, {}, { workbenchReachBottom() { reached += 1; } }]) {
  managementPage.selectComponent = selector => {
    assert.equal(selector, '#management-workbench');
    return component;
  };
  managementPage.onReachBottom();
}
assert.equal(reached, 1, '只有真实管理组件就绪后才能处理触底');
managementPage.data.activeTab = 'scoring';
managementPage.onReachBottom();
assert.equal(reached, 1, '评分页触底不得传给管理组件');

function createPage() {
  const page = Object.assign({}, pageDefinition, {
    data: JSON.parse(JSON.stringify(pageDefinition.data))
  });
  page.setData = function(patch) {
    Object.keys(patch || {}).forEach((key) => { this.data[key] = patch[key]; });
  };
  return page;
}

{
  const markup = require('node:fs').readFileSync(path.resolve(root, 'miniprogram/subpackages/workspace/pages/home/home.wxml'), 'utf8')
    .split(/\s+/).join(' ');
  assert.equal(markup.split('<view class="ui-list-filter-viewport"> <scroll-view class="ui-list-filter-scroll ui-dialog-scroll--x" scroll-x').length - 1, 5);
  assert.ok(markup.includes('class="result-group-arrow">{{expandedResultGroupClauseId === group.clauseId ?'));
  assert.ok(markup.split('class="result-group-body ')[1].split('<view class="ranked-list">')[0]
    .includes('wx:if="{{expandedResultGroupClauseId === group.clauseId}}"'));

  const readMini = file => require('node:fs').readFileSync(path.join(root, 'miniprogram', file), 'utf8');
  const pickerTemplate = readMini('components/personnel-picker/personnel-picker.wxml');
  // 两个入口共用底栏，不能再让人员名额提示随正文滚出，或仅在对象模式下显示。
  const footer = pickerTemplate.slice(pickerTemplate.indexOf('<view class="personnel-picker-footer'));
  assert.ok(footer.includes('<view class="object-picker-feedback"><slot name="footerFeedback"></slot></view>'));
  assert.ok(pickerTemplate.includes('{{filteredResults ? localeCopy.selectResults : selection.selectVisible}}'));
  const horizontal = readMini('subpackages/workspace/pages/home/home.wxss')
    .split('@media (orientation: landscape)')[1];
  const noticeStyle = horizontal.split('.ui-portal-surface--typing .merit-quota-notice')[1].split('}')[0];
  assert.ok(noticeStyle.includes('line-height: var(--ui-leading-control);'));
  assert.ok(noticeStyle.includes('max-width: 7em'));
  for (const [tag, id] of [['personnel-picker','merit-person-draft'],['scoring-object-picker','merit-object-draft']]) {
    const picker = markup.split('<' + tag + ' id="' + id + '"')[1].split('</' + tag + '>')[0];
    assert.ok(picker.includes('slot="footerFeedback" class="merit-quota-notice"'));
    assert.ok(picker.includes('{{!userDesigError && userDesigNotice}}'));
  }
  assert.ok(markup.includes('item.objectCountText : fmt.one(copy.peopleCount, item.count)'));
  assert.ok(markup.includes("publicationTargetKind === 'object' ? scoringExtension.objectResult : copy.scoringResults"));
  assert.ok(markup.includes('class="ui-static-badge" wx:if="{{filteredStatsData.count !== publicationMemberCount}}"'));
  assert.ok(markup.includes("filteredStatsData.count !== publicationMemberCount ? copy.publicationFilteredCount : publicationTargetKind === 'object' ? scoringExtension.objectTotal : copy.publicationCount"));
  const homeStyles = readMini('subpackages/workspace/pages/home/home.wxss');
  const retryActions = new Set(['retryWorkspaceAccess', 'loadScoringActivities', 'retryScoreTargets']);
  walkElements(markup, ({ name, attrs, classes }, parents) => {
    if (name !== 'button' || !retryActions.delete(attrs.bindtap)) return;
    assert.ok(parents.at(-1).classes.includes('card-actions'), attrs.bindtap);
    assert.ok(classes.includes('secondary-btn') && classes.includes('ui-motion-button'), attrs.bindtap);
    assert.ok(!classes.includes('link') && !classes.includes('ui-action-compact'), attrs.bindtap);
    if (attrs.bindtap === 'loadScoringActivities') assert.equal(attrs.disabled, '{{scoringActivitiesLoading}}');
  });
  assert.equal(retryActions.size, 0, '三处重新加载操作都要保留');
  assert.match(homeStyles, /\.targets-card \.card-actions \+ \.target-scroll\s*\{\s*margin-top:\s*var\(--ui-action-gap\)/);
  for (const selector of ['.targets-card .target-group-label', '.results-panel-card .member-detail .result-group-mode-chip']) {
    const group = homeStyles.split(selector)[1].split('}')[0];
    assert.ok(group.includes('max-width: 100%') && group.includes('overflow-wrap: anywhere'), selector);
  }
  assert.ok(markup.includes('data-value="{{item.label}}" data-department="{{item.departmentName}}"'));
  for (const anchor of ['grade', 'identity', 'department', 'object', 'work']) {
    assert.equal(markup.split("'result-" + anchor + "-selected'").length - 1, 2);
  }
  const page = createPage();
  const workGroups = ['D', 'E'].map(departmentName => ({ label: 'M', departmentName }));
  page._publicationRows = { flat: [], groups: [], workGroups };
  page.setData({ displayMode: 'grade', gradeDistribution: [{ grade: 'A', count: 2 }], resultWorkGroups: workGroups });
  for (const [key, value] of [['Grade', 'A'], ['ObjectGroup', 'G'], ['Identity', 'I'], ['Department', 'D'], ['WorkGroup', 'M']]) {
    const tap = () => page['onResultFilter' + key]({ currentTarget: { dataset: { value, department: 'E' } } });
    tap();
    assert.equal(page.data['resultFilter' + key], value);
    if (key === 'WorkGroup') assert.equal(page.data.resultWorkGroupDepartment, 'E');
    tap();
    assert.equal(page.data['resultFilter' + key], '');
  }
  assert.equal(page.data.resultWorkGroupDepartment, '');
}

{
  const page = createPage();
  const resultCopy = require('../miniprogram/subpackages/workspace/package-resources/locales/zh-CN/generated/subpackages/scoring/pages/admin/modules/resultBehavior');
  page.processRateTargetsResult({ status: 'success', targets: [
    { id:'a', name:'林', department:'宣传', identity:'委员', workGroup:'宣传', assignmentLabel:'委员 · 宣传 · 宣传' },
    { id:'b', name:'林', assignmentLabel:{ department:'活动', workGroup:'筹备组', identityCategory:'联络员' } },
    { id:'c', name:'林', historicalAssignmentUnavailable:true, department:'现部门', identity:'现身份', scoreStatus:'scored' },
    { id:'d', targetKind:'object', name:'场地', groupName:'教室', description:'说明' },
    { id:'e', name:'余', assignmentLabel:'历史岗位' }
  ] });
  const rows = page.data.targetGroups.flatMap(group => group.targets);
  assert.equal(rows.length, 5);
  const [first, second, stale, object, legacy] = ['a', 'b', 'c', 'd', 'e'].map(id => rows.find(row => row.id === id));
  assert.equal('targetList' in page.data, false, '评分对象只按分组传输一次');
  assert.deepEqual(first._roleTags.map(tag => tag.kind), ['department','workGroup','identity']);
  assert.deepEqual(second._roleTags.map(tag => tag.text), ['活动','筹备组','联络员']);
  assert.deepEqual(stale._roleTags, [{kind:'role',text:resultCopy.historicalAssignmentUnavailable}]);
  assert.ok(!page.data.targetGroups.some(group => group.identity === '现身份'));
  assert.equal(object._roleTags, undefined);
  assert.equal(object.description, '说明');
  assert.deepEqual(legacy._roleTags, [{kind:'role',text:'历史岗位'}]);
}

async function flush() {
  await Promise.resolve();
  await Promise.resolve();
  await new Promise(resolve => setImmediate(resolve));
}

function checkResultGroupToggle() {
  const page = createPage();
  const groups = ['a', 'b'].map(clauseId => ({ clauseId, displayMode: 'score',
    members: [{ assignmentId: clauseId, name: 'member-' + clauseId, finalScore: '20.000' }] }));
  const toggle = clauseId => page.toggleResultGroup({ currentTarget: { dataset: { clauseId } } });
  const first = { groups: groups.slice(0, 1) };
  const open = id => assert.equal(page.data.expandedResultGroupClauseId, id);
  page.showResultBatch(first, true);
  open('a');
  toggle('a');
  open('');
  page.showResultBatch(first, false);
  open('');
  toggle('a');
  open('a');
  toggle('a');
  page.showResultBatch(first, true);
  open('a');
  page.showResultBatch({ groups }, true);
  open('');
  toggle('a');
  open('a');
  page.onResultSearchInput({ detail: { value: 'member-b' } });
  open('b');
  toggle('b');
  open('');
  toggle('b');
  open('b');
  page.onResultFilterClear();
  open('a');
  toggle('b');
  open('b');
  toggle('b');
  open('');
}

async function checkResultReturn() {
  const page = createPage();
  page._isPageVisible = true;
  page.setData({ activeTab: 'results', publicationActivity: { id: 'activity-1' } });
  const label = 'W'.repeat(50);
  const members = Array.from({ length: 100 }, (_, i) => ({
    id: String(i), name: 'P' + (i + 1), groupName: i >= 98 ? label : 'X',
    displayFacts: { gradeName: 'A', identityCategoryName: 'I', departmentName: i === 99 ? 'E' : 'D', workGroupName: i >= 98 ? label : 'Y' }
  }));
  let targetKind = 'person';
  const tap = dataset => ({ currentTarget: { dataset } });
  publicationResponse = async ({ cursor }) => ({
    status: 'success', targetKind,
    groups: [{ clauseId: 'C', displayMode: 'grade', memberCount: members.length, members: cursor ? members.slice(50) : members.slice(0, 50) }],
    page: { offset: cursor ? 50 : 0, next: !cursor && members.length > 50 ? 'next' : '', total: members.length, stats: { count: members.length } }
  });
  try {
    await page.checkPublication();
    for (let i = 0; i < 6; i++) page.changeResultGroupPage(tap({ clauseId: 'C', step: 1 }));
    page.onHide();
    page._isPageVisible = true;
    members[99].name = 'P100-new';
    await page.checkPublication();
    assert.deepEqual(page.data.filteredGroups[0].members.map(row => row.name), ['P97', 'P98', 'P99', 'P100-new']);
    assert.equal(page.data.expandedResultGroupClauseId, 'C');
    page.onResultFilterWorkGroup(tap({ value: label, department: 'E' }));
    await page.checkPublication();
    assert.equal(page.data.resultWorkGroupDepartment, 'E');
    assert.equal(page.data.filteredStatsData.count, 1);
    assert.equal(page.data.publicationMemberCount, 100);
    assert.equal(page.data.filteredGroups[0].members[0].name, 'P100-new');
    members.pop();
    await page.checkPublication();
    assert.equal(page.data.resultFilterWorkGroup, '');
    assert.equal(page.data.filteredStatsData.count, 99);
    page.onResultFilterGrade(tap({ value: 'A' }));
    targetKind = 'object';
    await page.checkPublication();
    assert.equal(page.data.resultFilterGrade, '');
    const objectCount = count => page.data.copy.publicationObjectCountValue.replace('{count}', count);
    assert.equal(page.data.publicationCountText, page.data.copy.publicationObjectCount.replace('{count}', 99));
    assert.equal(page.data.filteredGroups[0].objectCountText, objectCount(99));
    assert.equal(page.data.gradeDistribution[0].objectCountText, objectCount(99));
    page.onResultFilterObjectGroup(tap({ value: label }));
    await page.checkPublication();
    assert.equal(page.data.filteredStatsData.count, 1);
    assert.equal(page.data.filteredGroups[0].objectCountText, objectCount(1));
    assert.equal(page.data.publicationMemberCount, 99);
    page.onResultSearchInput({ detail: { value: 'missing' } });
    assert.equal(page.data.filteredStatsData.count, 0);
    assert.equal(page.data.publicationMemberCount, 99);
    page.setData({ publicationActivity: { id: 'activity-2' } });
    await page.checkPublication();
    assert.equal(page.data.resultFilterObjectGroup, '');
    assert.equal(page.data.filteredStatsData.count, 99);
    for (let i = 0; i < 6; i++) page.changeResultGroupPage(tap({ clauseId: 'C', step: 1 }));
    members.length = 20;
    await page.checkPublication();
    assert.equal(page.data.filteredGroups[0].page, 1);
    page.onResultSearchInput({ detail: { value: 'P20' } });
    await page.checkPublication();
    assert.equal(page.data.filteredStatsData.count, 1);
    publicationResponse = async () => ({ status: 'no_permission' });
    await page.checkPublication();
    assert.equal(page.data.hasViewPerm, false);
    assert.equal(page.data.filteredGroups.length, 0);
    assert.equal(page._publicationRows, null);
  } finally {
    publicationResponse = null;
  }
}

async function checkPublicationBoundary(scenario) {
  const page = createPage();
  page._isPageVisible = true;
  page.setData({ activeTab: 'results', publicationActivity: { id: 'activity-1' } });
  const tap = dataset => ({ currentTarget: { dataset } });
  const members = Array.from({ length: 100 }, (_, i) => ({
    assignmentId: String(i), name: 'P' + (i + 1),
    displayFacts: {
      gradeName: 'A', identityCategoryName: i >= 96 ? 'I2' : 'I1',
      departmentName: i >= 98 ? 'E' : 'D', workGroupName: 'W'
    }
  }));
  let limit = 100;
  const batch = async ({ cursor = 0 }) => {
    const end = Math.min(limit, cursor + (cursor ? 64 : 32));
    return { status: 'success', targetKind: 'person',
      groups: [{ clauseId: 'C', displayMode: 'grade', memberCount: limit, members: members.slice(cursor, end) }],
      page: { offset: cursor, next: end < limit ? end : null, total: limit, stats: { count: limit } } };
  };
  publicationResponse = batch;
  const assertCleared = () => {
    assert.equal(page.data.hasViewPerm, false);
    assert.equal(page.data.publicationMemberCount, 0);
    assert.equal(page._publicationRows, null);
    assert.deepEqual(page._publicationGroupPages, {});
    for (const key of ['filteredGroups', 'filteredResults', 'resultIdentities', 'resultDepartments',
      'resultWorkGroups', 'resultObjectGroups', 'gradeDistribution']) assert.deepEqual(page.data[key], [], key);
    for (const key of ['resultFilterDepartment', 'resultFilterIdentity', 'resultFilterWorkGroup',
      'resultWorkGroupDepartment', 'resultFilterGrade', 'resultSearchText', 'resultFilterObjectGroup',
      'expandedResultGroupClauseId', 'publicationCountText']) assert.equal(page.data[key], '', key);
    assert.equal(page.data.filteredStatsData.count, 0);
  };
  try {
    await page.checkPublication();
    if (scenario === 'pages') {
      for (let i = 0; i < 6; i++) page.changeResultGroupPage(tap({ clauseId: 'C', step: 1 }));
      limit = 20;
      await page.checkPublication();
      assert.equal(page.data.filteredGroups[0].page, 1);
      limit = 100;
      await page.checkPublication();
      assert.equal(page.data.filteredGroups[0].page, 1, '人数增加不能跳回已失效的页码');
      return;
    }
    page.onResultFilterIdentity(tap({ value: 'I2' }));
    page.onResultFilterDepartment(tap({ value: 'E' }));
    page.onResultFilterWorkGroup(tap({ value: 'W', department: 'E' }));
    page.onResultFilterGrade(tap({ value: 'A' }));
    page.onResultSearchInput({ detail: { value: 'P100' } });
    page.toggleResultGroup(tap({ clauseId: 'C' }));
    if (scenario.startsWith('retry')) {
      publicationResponse = async data => {
        if (scenario === 'retryPartial' && !data.cursor) return batch(data);
        throw new Error('offline');
      };
      await page.checkPublication();
      assert.equal(page.data.publicationResultsFailed, true);
      assert.equal(page.data.resultSearchText, 'P100');
      const meritReads = calls.filter(name => name === 'getPublicMeritList').length;
      if (scenario === 'retrySwitch') page.setData({ publicationActivity: { id: 'activity-2' } });
      if (scenario === 'retryRemoved') limit = 96;
      publicationResponse = async data => {
        if (scenario === 'retryDenied') return { status: 'no_permission' };
        const response = await batch(data);
        if (scenario === 'retryMode') response.groups[0].displayMode = 'score';
        if (scenario === 'retryKind') response.targetKind = 'object';
        return response;
      };
      page.retryPublication();
      await flush();
      assert.equal(page.data.publicationResultsFailed, false);
      assert.equal(page.data.publicationAccessLoading, false);
      assert.equal(calls.filter(name => name === 'getPublicMeritList').length, meritReads);
      if (scenario === 'retryDenied') return assertCleared();
      if (scenario === 'retrySwitch' || scenario === 'retryMode' || scenario === 'retryKind') {
        assert.equal(page.data.resultFilterDepartment, '');
        assert.equal(page.data.resultFilterGrade, '');
        assert.equal(page.data.resultSearchText, '');
        assert.equal(page.data.filteredStatsData.count, 100);
        return;
      }
      assert.equal(page.data.resultSearchText, 'P100');
      assert.equal(page.data.resultFilterGrade, 'A');
      const removed = scenario === 'retryRemoved';
      assert.equal(page.data.resultFilterIdentity, removed ? '' : 'I2');
      assert.equal(page.data.resultFilterDepartment, removed ? '' : 'E');
      assert.equal(page.data.resultFilterWorkGroup, removed ? '' : 'W');
      assert.equal(page.data.resultWorkGroupDepartment, removed ? '' : 'E');
      assert.equal(page.data.filteredStatsData.count, removed ? 0 : 1);
      if (!removed) assert.equal(page.data.filteredGroups[0].members[0].name, 'P100');
      return;
    }
    if (scenario === 'lastBatch' || scenario === 'interrupted') {
      if (scenario === 'interrupted') {
        let release;
        publicationResponse = data => data.cursor ? new Promise(resolve => { release = resolve; }) : batch(data);
        const pending = page.checkPublication();
        await flush();
        page.onHide();
        release(await batch({ cursor: 32 }));
        await pending;
        page._isPageVisible = true;
        publicationResponse = batch;
      }
      await page.checkPublication();
      assert.equal(page.data.resultFilterIdentity, 'I2');
      assert.equal(page.data.resultFilterDepartment, 'E');
      assert.equal(page.data.resultWorkGroupDepartment, 'E');
      assert.equal(page.data.resultSearchText, 'P100');
      assert.equal(page.data.filteredStatsData.count, 1);
      assert.equal(page.data.filteredGroups[0].members[0].name, 'P100');
      return;
    }
    if (scenario === 'switch') {
      page.setData({ publicationActivity: { id: 'activity-2' } });
      publicationResponse = async () => { throw new Error('offline'); };
      await page.checkPublication();
      assertCleared();
      assert.equal(page.data.publicationResultsFailed, true);
      return;
    }
    publicationResponse = async () => ({ status: scenario });
    await page.checkPublication();
    assertCleared();
    assert.equal(page.data.hasMeritPerm, true, '公示结果失去权限不能同时清空独立的评优名单');
  } finally {
    publicationResponse = null;
  }
}

async function checkBatchWorkStopsOffPage() {
  const page = createPage();
  page._isPageVisible = true;
  page.setData({ publicationActivity: { id: 'activity-1' } });
  const stats = { count: 3, maxScore: '10', avgScore: '9' };
  const batch = (offset, next, members) => ({
    status: 'success', groups: [{ clauseId: 'group', memberCount: 3, members }],
    page: { offset, next, total: 3, stats }
  });
  const first = batch(0, 'two', [{ id: 'first', sortScore: 10 }]);
  const second = batch(1, 'three', [{ id: 'second', sortScore: 9 }]);
  let release;
  const cursors = [];
  publicationResponse = data => {
    cursors.push(data.cursor || '');
    return data.cursor ? new Promise(resolve => { release = resolve; }) : Promise.resolve(first);
  };
  try {
    const request = page.checkPublication();
    await flush();
    await flush();
    assert.deepEqual(cursors, ['', 'two']);
    const oldRow = page._publicationRows.groups[0].members[0];
    page.onHide();
    release(second);
    await request;
    assert.deepEqual(cursors, ['', 'two']);
    assert.equal(page._publicationRows.groups[0].members.length, 1);

    const view = require(path.join(root, 'shared/scoringPublicationView.js'));
    page.showResultBatch(view.appendResultBatch(first, second), false);
    assert.equal(page._publicationRows.groups[0].members[0], oldRow);
    assert.deepEqual(page.data.filteredGroups[0].members.map(row => [row.id, row.rank]), [['first', 1], ['second', 2]]);
    assert.deepEqual(page.data.statsData, stats);
  } finally {
    publicationResponse = null;
  }
}

(async function run() {
  checkResultGroupToggle();
  await checkResultReturn();
  for (const scenario of ['lastBatch', 'interrupted', 'pages', 'switch', 'not_bound', 'activity_not_found', 'no_permission', 'not_published',
    'retry', 'retryPartial', 'retryRemoved', 'retrySwitch', 'retryDenied', 'retryMode', 'retryKind']) {
    await checkPublicationBoundary(scenario);
  }
  await checkBatchWorkStopsOffPage();
  const page = createPage();
  page.onLoad({ subApp: 'scoring' });
  page.onShow();
  await flush();

  assert.equal(consumed, true);
  assert.equal(page.data.targetGroups.flatMap(group => group.targets).length, 1, '首次进入应加载被评分人');
  assert.equal(page.data.hasViewPerm, true, '首次权限加载后应显示结果公示');
  assert.equal(page.data.hasMeritPerm, true, '首次权限加载后应显示评优名单');
  const firstActivityCalls = calls.filter((name) => name === 'listAccessibleScoreActivities').length;
  assert.equal(firstActivityCalls, 1, '首次进入应读取可见活动目录');
  const firstPublicationCalls = calls.filter((name) => name === 'getPublicResults').length;

  pendingTargets = {};
  page.onShow();
  assert.equal(page.data.targetGroups.flatMap(group => group.targets).length, 1, '从评分页返回时必须保留已有名单');
  assert.equal(page.data.targetsLoading, false, '返回后后台刷新不得用加载态遮住已有名单');
  await flush();
  assert.equal(calls.filter((name) => name === 'listAccessibleScoreActivities').length, firstActivityCalls + 1,
    '返回时应重新核对可见活动，但保留原活动选择');
  assert.equal(page.data.currentActivity.id, 'activity-1');
  assert.equal(calls.filter((name) => name === 'getPublicResults').length, firstPublicationCalls,
    '停留在评分页签时不得触发公示重算');

  respond(pendingTargets.options, {
    status: 'success',
    targets: [{ id: 'assignment-target', name: '测试成员', identity: '成员', scoreStatus: 'scored' }]
  });
  pendingTargets = null;
  assert.equal(page.data.scoringStats.scored, 1, '后台刷新应更新评分状态');

  failPublication = true;
  await page.checkPublication();
  assert.equal(page.data.hasViewPerm, true, '公示临时失败不得删除已有页签');
  assert.equal(page.data.hasMeritPerm, true, '评优临时失败不得删除已有页签');

  failPublication = false;
  designationOptions = ['assignment-1', 'assignment-2', 'assignment-3'].map(id => ({ id, assignmentId: id, targetIdentityId: 'target', clauseIds: ['merit-clause'] }));
  designatedRows = designationOptions.map(option => ({ ...option, clauseId: 'merit-clause' }));
  await page.checkPublication();
  const award = require(path.join(root, 'shared', 'locales', 'zh-CN', 'scoringPublication')).awardSelection;
  assert.equal(page.data.meritRuleGroups[0].members.length, 3);
  assert.equal(page.data.meritRuleGroups[0].overCount, award.savedOverCount.replace('{extra}', '1'));
  page.openUserDesignation({ currentTarget: { dataset: { groupKey: 'merit-clause' } } });
  assert.equal(page.data.showUserDesigPopup, true);
  assert.equal(page.data.userDesigSelectedList.length, 3);
  assert.equal(page.data.userDesigNotice, award.selectFewer.replace('{extra}', '1'));
  page.onUserDesignationChange({detail:{count:2}});
  assert.equal(page.data.userDesigNotice, '');
  page.onUserDesignationChange({detail:{count:1}});
  assert.equal(page.data.userDesigNotice, award.selectMore.replace('{missing}', '1'));
  await page.confirmSharedUserDesignation({ detail: { keys: designationOptions.map(option => option.id) } });
  await page.confirmSharedUserDesignation({ detail: { keys: designationOptions.map(option => option.id) } });
  assert.deepEqual(toasts.slice(-2), Array(2).fill(award.selectFewer.replace('{extra}', '1')));
  await page.confirmSharedUserDesignation({ detail: { keys: ['assignment-1'] } });
  assert.equal(toasts.at(-1), award.selectMore.replace('{missing}', '1'));
  assert.equal(designationWrites.length, 0);

  const publicReadsBeforeSave = calls.filter(name => name === 'getPublicResults').length;
  const validSelection = { detail: { keys: ['assignment-1', 'assignment-2'] } };
  await page.confirmSharedUserDesignation(validSelection);
  assert.deepEqual(designationWrites[0], { clauseIds: ['merit-clause'], clauseId: 'merit-clause', publicationId: 'publication-1', designationAssignmentIds: validSelection.detail.keys });
  assert.equal(page.data.meritRuleGroups[0].members.length, 2);
  assert.equal(page.data.showUserDesigPopup, false);
  assert.equal(toasts.at(-1), award.saveSuccess);
  assert.equal(calls.filter(name => name === 'getPublicResults').length, publicReadsBeforeSave);

  page.openUserDesignation({ currentTarget: { dataset: { groupKey: 'merit-clause' } } });
  rejectedDesignation = new Error('backend transport detail');
  await page.confirmSharedUserDesignation(validSelection);
  await page.confirmSharedUserDesignation(validSelection);
  assert.equal(designationWrites.length, 2);
  assert.equal(page.data.showUserDesigPopup, true);
  assert.equal(page.data.userDesigError, award.saveResultUnknown);
  await page.refreshMeritAfterSave();
  assert.equal(page.data.showUserDesigPopup, false);
  assert.equal(designationWrites.length, 2);
  assert.equal(toasts.at(-1), award.saveSuccess);

  rejectedDesignation = null;
  const open = () => page.openUserDesignation({ currentTarget: { dataset: { groupKey: 'merit-clause' } } });
  const resume = async () => { page.onHide(); page.onShow(); await flush(); };
  page.data.activeTab = 'meritList';
  let selected = ['assignment-1', 'assignment-3'];
  page.selectComponent = id => id === '#merit-person-draft' ? { data: { draftKeys: selected } }
    : id === '#merit-object-draft' ? { data: { selected } } : null;
  open();
  await resume();
  assert.equal(page.data.showUserDesigPopup, true);
  assert.deepEqual(page.data.userDesigSelectedList, selected);
  selected = [];
  await resume();
  assert.deepEqual(page.data.userDesigSelectedList, []);
  assert.equal(page.data.showUserDesigPopup, true);
  selected = ['assignment-1', 'assignment-3'];
  let release;
  pendingDesignation = new Promise(resolve => { release = resolve; });
  const submitting = page.confirmSharedUserDesignation({ detail: { keys: selected } });
  assert.equal(page.data.userDesigSaving, true);
  await resume();
  assert.equal(page.data.userDesigSaving, false);
  assert.equal(page.data.userDesigError, award.savedListDiffers);
  release({ status: 'success' });
  await submitting;
  assert.equal(page.data.showUserDesigPopup, true);
  assert.deepEqual(page.data.userDesigSelectedList, selected);
  assert.equal(designationWrites.length, 3);
  pendingDesignation = null;
  rejectedDesignation = new Error('network');
  await page.confirmSharedUserDesignation({ detail: { keys: selected } });
  designatedRows = designationOptions.filter(row => selected.includes(row.id)).map(row => ({ ...row, clauseId: 'merit-clause' }));
  await resume();
  assert.equal(page.data.showUserDesigPopup, false);
  assert.equal(designationWrites.length, 4);
  assert.equal(toasts.at(-1), award.saveSuccess);

  open();
  await page.confirmSharedUserDesignation({ detail: { keys: selected } });
  assert.equal(page.data.userDesigSaveUnknown, true);
  selected = ['assignment-2'];
  await page.refreshMeritAfterSave();
  assert.equal(page.data.showUserDesigPopup, true);
  assert.equal(page.data.userDesigSaveUnknown, false);
  assert.deepEqual(page.data.userDesigSelectedList, selected);
  page.closeUserDesignation();
  assert.equal(designationWrites.length, 5);

  meritOverride = { status: 'success', canDesignate: true, targetKind: 'object', publicationId: 'objects',
    clauses: [{ id: 'merit-clause', scopeType: 'all_objects' }], meritList: [],
    designationCandidates: [{ id: 'object-A', objectId: 'object-A', name: 'A', clauseIds: ['merit-clause'] }] };
  await page.checkPublication();
  open();
  selected = ['object-A'];
  await resume();
  assert.equal(page.data.showUserDesigPopup, true);
  assert.deepEqual(page.data.userDesigObjectIds, selected);
  meritOverride = { status: 'no_permission' };
  await resume();
  assert.equal(page.data.showUserDesigPopup, false);
  assert.deepEqual(page.data.userDesigObjectIds, []);
  assert.equal(page.data.canEditMerit, false);
  assert.equal(designationWrites.length, 5);
  meritOverride = null;
  await page.checkPublication();
  page.data.activeTab = 'meritList';
  open();
  page.onHide();
  snapshot.contextId = 'different-assignment';
  page.onShow();
  await flush();
  assert.equal(page.data.showUserDesigPopup, false);
  assert.equal(designationWrites.length, 5);

  publicationResponse = async () => ({ status: 'success', targetKind: 'person', results: [
    { id: 'member', name: 'old-context', finalScore: 90 }
  ] });
  await page.checkPublication();
  await page.switchUserTab({ currentTarget: { dataset: { tab: 'results' } } });
  assert.equal(page.data.activeTab, 'results');
  page.onResultSearchInput({ detail: { value: 'old-context' } });
  assert.equal(page.data.filteredStatsData.count, 1);
  publicationResponse = async () => { throw new Error('offline'); };
  await page.checkPublication({ merit: false });
  assert.equal(page.data.publicationResultsFailed, true);
  assert.equal(page.data.resultSearchText, 'old-context');
  publicationResponse = null;
  page.onHide();
  snapshot.contextId = 'new-assignment';
  page.onShow();
  await flush();
  assert.equal(page.data.resultSearchText, '');
  assert.equal(page.data.publicationResultsFailed, false);
  assert.deepEqual(page.data.filteredResults, []);
  console.log('评分工作台返回加载与页签稳定性、评优名额及保存核对测试通过');
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
