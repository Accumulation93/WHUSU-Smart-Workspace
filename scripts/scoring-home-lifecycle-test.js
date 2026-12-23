const assert = require('node:assert/strict');
const path = require('node:path');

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

async function flush() {
  await Promise.resolve();
  await Promise.resolve();
  await new Promise(resolve => setImmediate(resolve));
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
  await checkBatchWorkStopsOffPage();
  const page = createPage();
  page.onLoad({ subApp: 'scoring' });
  page.onShow();
  await flush();

  assert.equal(consumed, true);
  assert.equal(page.data.targetList.length, 1, '首次进入应加载被评分人');
  assert.equal(page.data.hasViewPerm, true, '首次权限加载后应显示结果公示');
  assert.equal(page.data.hasMeritPerm, true, '首次权限加载后应显示评优名单');
  const firstActivityCalls = calls.filter((name) => name === 'listAccessibleScoreActivities').length;
  assert.equal(firstActivityCalls, 1, '首次进入应读取可见活动目录');
  const firstPublicationCalls = calls.filter((name) => name === 'getPublicResults').length;

  pendingTargets = {};
  page.onShow();
  assert.equal(page.data.targetList.length, 1, '从评分页返回时必须保留已有名单');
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

  console.log('评分工作台返回加载与页签稳定性、评优名额及保存核对测试通过');
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
