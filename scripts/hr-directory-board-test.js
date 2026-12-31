'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');
const fs = require('node:fs');
const path = require('node:path');

global.wx = { getStorageSync() { return ''; } };
global.Behavior = definition => definition;
const api = require('../miniprogram/utils/api');
const appToast = require('../miniprogram/utils/appToast');
const personnel = require('../shared/locales/zh-CN/adminPersonnel');
const insightCopy = require('../shared/locales/zh-CN/workspaceInsights');
const admin = require('../shared/locales/zh-CN/generated/subpackages/scoring/pages/admin/admin');
let governance;
api.callFunction = async ({ name }) => {
  assert.equal(name, 'listHrGovernance');
  return governance;
};
const directory = require('../miniprogram/subpackages/scoring/pages/admin/modules/hrInfoBehavior');
const accounts = require('../miniprogram/subpackages/scoring/pages/admin/modules/authPersonnelBehavior');
const { emptyHrProfileFilters } = require('../miniprogram/subpackages/scoring/pages/admin/modules/adminUtils');

function fixture(rows) {
  governance = { status: 'success', rows, totals: { total: rows.length } };
  return {
    ...accounts.methods, ...directory.methods, _pageVisible: true,
    data: {
      hasPermission: true, activeTab: 'hrInfo', hrInfoMode: 'profiles',
      hrProfileFilters: emptyHrProfileFilters(), canReadAuthGovernance: true
    },
    async callCloud(name) {
      assert.equal(name, 'listHrProfileAdminData');
      return { status: 'success', rows };
    },
    setLoading(key, value) { this.data.loadingMap[key] = value; },
    setData(patch) {
      for (const [key, value] of Object.entries(patch)) {
        const match = /^hrProfileRows\[(\d+)\]$/.exec(key);
        if (match) this.data.hrProfileRows[Number(match[1])] = value;
        else this.data[key] = value;
      }
    }
  };
}

function board(page, active, left) {
  assert.deepEqual(page.data.hrDirectoryBoard, {
    title: personnel.directoryTotal, value: active + left,
    items: [
      { key: 'active', label: admin.hrMembershipActive, value: active, tone: 'blue' },
      { key: 'left', label: admin.hrMembershipLeft, value: left, tone: 'slate' }
    ]
  });
}

for (const method of ['loadHrProfileAdminData', 'loadHrGovernanceDirectory']) {
  test(method + ' 按全部匹配成员计数，多岗位和翻页不改变分布', async () => {
    const rows = Array.from({ length: 75 }, (_, i) => ({
      id: String(i), personId: 'p' + i, name: (i < 63 ? 'A' : 'B') + i,
      membershipStatus: i < 63 ? 'active' : 'left',
      assignments: i === 0 ? [{ assignmentId: 'a' }, { assignmentId: 'b' }] : []
    }));
    const page = fixture(rows);
    await page[method]();
    assert.equal(page.data.hrProfileRows.length, 50);
    assert.equal(page.data.hrProfileHasMore, true);
    board(page, 63, 12);
    page.loadMoreHrProfileRows();
    assert.equal(page.data.hrProfileRows.length, 75);
    board(page, 63, 12);
    page.onHrProfileKeywordInput({ detail: { value: 'B' } });
    board(page, 0, 12);
    page.onHrProfileFilterGroupChange({ detail: { field: 'membershipStatuses', value: ['active'] } });
    assert.equal(page.data.hrDirectoryBoard, null);
    page.resetHrProfileFilters();
    page.onHrProfileSortChange({ detail: { value: 1 } });
    board(page, 63, 12);
    delete rows[74].membershipStatus;
    await page[method]();
    assert.equal(page.data.hrDirectoryBoard, null);
    page.onHrProfileKeywordInput({ detail: { value: 'A' } });
    board(page, 63, 0);
    rows[74].membershipStatus = 'unknown';
    page.resetHrProfileFilters();
    await page[method]();
    assert.equal(page.data.hrDirectoryBoard, null);
  });
}

test('人事明细只在展开后统计全量可见人员，按同一工作角色联合筛选并剔除兼任重复项', async () => {
  const role = (assignmentId, department, identityCategoryName) =>
    ({ assignmentId, department, departmentId: department + '-id', identityCategoryName });
  const page = fixture(Array.from({ length: 77 }, (_, index) => ({
    id: 'hr' + index, personId: 'person' + index, name: 'secret-name' + index,
    assignments: index === 0 ? [role('a', 'North', 'Leader'), role('b', 'North', 'Leader'), role('c', 'South', 'Member')]
      : index === 76 ? [] : [role('d' + index, 'North', 'Member')]
  })));
  await page.loadHrProfileAdminData();
  const choose = value => page.onHrInsightChange({ detail: { value } });
  assert.equal(page.data.hrInsights, null);
  assert.equal(page.data.hrDirectoryBoard, null);
  assert.equal(page.data.hrProfileRows.length, 50);
  assert.equal(page.data.hrInsightAvailable, true);
  choose({});
  assert.equal(page.data.hrInsights.total, 77);
  assert.deepEqual(page.data.hrInsights.comparison.items.map(item => item.value), [76, 1, 1]);
  assert.equal(page.data.hrInsights.note, insightCopy.hr.multiple);
  assert.doesNotMatch(JSON.stringify(page.data.hrInsights), /person\d|secret-name|assignmentId|studentId/);
  choose({ department: 'South', identity: 'Leader' });
  assert.equal(page.data.hrInsights.total, 0);
  choose({ group: 'identity' });
  page.onHrProfileFilterGroupChange({ detail: { field: 'departments', value: ['South-id'] } });
  assert.equal(page.data.hrInsights.total, 1);
  assert.equal(page.data.hrInsights.note, undefined);
  assert.deepEqual(page.data.hrInsights.comparison.items.map(item => item.label), ['Member']);
  page.resetHrProfileFilters();
  assert.equal(page.data.hrInsights.total, 77);
  choose(null);
  page._pageVisible = false;
  choose({});
  assert.equal(page.data.hrInsights, null);
  page._pageVisible = true;
  page.data.canReadAuthGovernance = false;
  choose({});
  assert.equal(page.data.hrInsights, null);
});

test('按账号筛选的行级更新即使人数不变也重新统计', async () => {
  const page = fixture([
    { id: 'a', personId: 'p1', membershipStatus: 'active', auth: { status: 'verified' } },
    { id: 'b', personId: 'p2', membershipStatus: 'left', auth: { status: 'frozen' } }
  ]);
  await page.loadHrProfileAdminData();
  page.onHrProfileFilterGroupChange({ detail: { field: 'accountStates', value: ['verified'] } });
  board(page, 1, 0);
  page.patchHrGovernanceBatch([
    { personId: 'p1', patch: { status: 'frozen' } },
    { personId: 'p2', patch: { status: 'verified' } }
  ]);
  assert.deepEqual(page.data.hrProfileRows.map(row => row.id), ['b']);
  board(page, 0, 1);
  page.patchHrGovernance('p2', { status: 'frozen' });
  assert.equal(page.data.hrDirectoryBoard, null);
});

test('状态权限、读取失败、迟到结果与未取得完整目录时都不补算', async t => {
  t.mock.method(appToast, 'showToast', () => {});
  const rows = [{ id: 'a', name: 'Alice', membershipStatus: 'active' }];
  const page = fixture(rows);
  await page.loadHrGovernanceDirectory();
  board(page, 1, 0);
  let resolve;
  page.callCloud = () => new Promise(done => { resolve = done; });
  const late = page.loadHrProfileAdminData();
  assert.equal(page.data.hrDirectoryBoard, null);
  governance.totals.total = 2;
  await page.loadHrGovernanceDirectory();
  resolve({ status: 'success', rows });
  await late;
  assert.equal(page.data.hrDirectoryBoard, null);
  governance.totals.total = 1;
  page.callCloud = async () => ({ status: 'success', rows: [{ id: 'a', name: 'Alice' }] });
  await page.loadHrProfileAdminData();
  assert.equal(page.data.hrDirectoryBoard, null);
  await page.loadHrGovernanceDirectory();
  board(page, 1, 0);
  page.callCloud = async () => ({ status: 'forbidden' });
  await page.loadHrProfileAdminData();
  page.onHrProfileKeywordInput({ detail: { value: 'Alice' } });
  assert.equal(page.data.hrProfileRows.length, 1);
  assert.equal(page.data.hrDirectoryBoard, null);
});

test('工作台实际打包的两种目录都能取得看板文案、统计和筛选', async () => {
  const workbench = require('../miniprogram/subpackages/workspace/package-resources/subpackages/scoring/pages/admin/modules/hrInfoBehavior');
  const governanceModule = require('../miniprogram/subpackages/workspace/package-resources/subpackages/scoring/pages/admin/modules/authPersonnelBehavior');
  const page = Object.assign(fixture([
    { id: 'a', name: 'Alice', membershipStatus: 'active', assignments: [{ assignmentId: '1', department: 'North' }] },
    { id: 'b', name: 'Bob', membershipStatus: 'left', assignments: [{ assignmentId: '2', department: 'West' }] }
  ]), workbench.methods, governanceModule.methods);
  for (const method of ['loadHrProfileAdminData', 'loadHrGovernanceDirectory']) {
    await page[method]();
    board(page, 1, 1);
    page.onHrInsightChange({ detail: { value: {} } });
    assert.equal(page.data.hrInsights.total, 2);
    page.onHrProfileKeywordInput({ detail: { value: 'Bob' } });
    board(page, 0, 1);
    assert.equal(page.data.hrInsights.total, 1);
    page.resetHrProfileFilters();
  }
});

test('独立与内嵌工作台都在结果列表前接入分布，保留分批展示提示', () => {
  const root = path.resolve(__dirname, '../miniprogram/subpackages');
  for (const file of ['scoring/pages/admin/adminWorkbench.json', 'workspace/pages/admin/admin.json']) {
    const components = JSON.parse(fs.readFileSync(path.join(root, file), 'utf8')).usingComponents;
    assert.ok(components['metric-board'].endsWith('/components/metric-board/metric-board'));
    assert.ok(components['insight-board'].endsWith('/components/insight-board/insight-board'));
  }
  for (const prefix of ['', 'main/templates/package-resources/subpackages/']) {
    const source = fs.readFileSync(path.join(root, prefix, 'scoring/pages/admin/adminWorkbenchContent.wxml'), 'utf8');
    const start = source.indexOf('model="{{hrDirectoryBoard}}"');
    assert.ok(source.indexOf('bindchange="onHrInsightChange"') > start);
    assert.ok(start > source.indexOf('<hr-directory-controls') && start < source.indexOf('class="list-card hr-directory-results"'));
    assert.match(source, /!hrDirectoryBoard \|\| hrProfileHasMore\}\}">.*hrProfileResultSummary/);
  }
});
