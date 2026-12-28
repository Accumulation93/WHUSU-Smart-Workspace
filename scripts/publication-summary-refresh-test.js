const assert = require('assert');
const fs = require('node:fs');
const path = require('node:path');

const storage = new Map([
  ['activeOrgId', 'org-b'],
  ['activeOrgVersion', 2],
  ['activeRole', 'admin'],
  ['token', 'test-token']
]);
let behaviorDefinition;

global.wx = {
  getStorageSync(key) { return storage.get(key); },
  setStorageSync(key, value) { storage.set(key, value); },
  removeStorageSync(key) { storage.delete(key); },
  showToast() {}
};
global.Behavior = function(definition) {
  behaviorDefinition = definition;
  return definition;
};

require('../miniprogram/subpackages/scoring/pages/admin/modules/publicationBehavior');

function applyPatch(target, patch) {
  Object.keys(patch).forEach((key) => {
    if (key.indexOf('.') < 0) {
      target[key] = patch[key];
      return;
    }
    const parts = key.split('.');
    let cursor = target;
    for (let index = 0; index < parts.length - 1; index += 1) {
      if (!cursor[parts[index]]) cursor[parts[index]] = {};
      cursor = cursor[parts[index]];
    }
    cursor[parts[parts.length - 1]] = patch[key];
  });
}

async function run() {
  const markup = fs.readFileSync(path.join(__dirname, '../miniprogram/subpackages/scoring/pages/admin/adminWorkbenchContent.wxml'), 'utf8');
  assert.ok(!markup.includes('publication-editor-status'));
  assert.ok(markup.includes('pubViewRuleForm.clauseEditingIndex >= 0 ? localeCopy.copy_9e2afcd01b : localeCopy.copy_247f66ca71'));
  assert.ok(markup.includes('pubMeritRuleForm.clauseEditingIndex >= 0 ? localeCopy.copy_efa712e243 : localeCopy.copy_7844b14771'));
  assert.strictEqual(markup.split("publicationTargetKind === 'object' && c.targetIdentity && c.targetIdentity !== scoringExtension.targets").length - 1, 2);
  const empty = markup.split('wx:elif="{{meritSummaryLoaded && !meritSummaryGroups.length}}"')[1].split('class="merit-group-card"')[0];
  assert.ok(empty.includes("publicationTargetKind === 'object' ? scoringExtension.noAwardedObjects : localeCopy.copy_9d6febb814"));
  assert.ok(empty.includes("meritSummaryLoaded && publicationTargetKind !== 'object' && meritSummaryGroups.length && !meritSummaryFilteredGroups.length"));
  assert.ok(empty.includes('localeCopy.copy_e1c977eb9b'));
  assert.ok(!empty.includes('empty-desc'));
  assert.ok(markup.includes('empty-text="{{localeCopy.copy_9d6febb814}}"'));
  assert.ok(markup.includes('wx:if="{{!group.members.length}}" class="scoring-object-table-empty">{{scoringExtension.noAwardedObjects}}'));

  const calls = [];
  const page = {
    data: {
      publicationForm: {
        id: '',
        activityId: 'activity-b',
        activityName: '乙组织评优活动',
        isPublished: false
      },
      currentActivityId: 'activity-b',
      meritSummaryGroups: [{ clauseId: 'stale-clause', members: [] }]
    },
    setData(patch) {
      applyPatch(this.data, patch);
    },
    setLoading() {},
    callCloud(name) {
      calls.push(name);
      if (name === 'getResultPublication') {
        return Promise.resolve({
          status: 'success',
          publication: {
            id: 'publication-b',
            activityId: 'activity-b',
            isPublished: true
          },
          viewRules: [],
          meritRules: [],
          meritListDesignations: []
        });
      }
      if (name === 'getMeritListSummary') {
        return Promise.resolve({
          status: 'success',
          groups: [{
            clauseId: 'clause-b',
            members: [{
              id: 'hr-b',
              name: '乙组织成员',
              department: '组织部',
              identity: '成员',
              workGroup: '综合组'
            }]
          }]
        });
      }
      return Promise.reject(new Error('未知接口'));
    }
  };
  Object.assign(page, behaviorDefinition.methods);

  await page.loadPublicationData('activity-b');

  assert.deepStrictEqual(calls, ['getResultPublication', 'getMeritListSummary'], '公示数据刷新后必须继续刷新评优汇总');
  assert.strictEqual(page.data.meritSummaryGroups[0].clauseId, 'clause-b', '组织切换后不得保留旧组织汇总');
  assert.strictEqual(page.data.meritSummaryGroups[0].members[0].name, '乙组织成员', '必须展示当前组织已指定人选');
  assert.strictEqual(page.data.meritSummaryLoading, false, '汇总完成后必须结束加载状态');
  assert.strictEqual(page.data.meritSummaryLoaded, true, '只有成功返回后才能展示真实空状态');
  assert.strictEqual(page.data.meritSummaryLoadFailed, false, '成功返回不得显示加载失败');

  const all = page.data.meritSummaryFilterDept;
  page.setData({ meritSummaryFilterDept: '其他部门' });
  page.applyMeritSummaryFilters();
  assert.strictEqual(page.data.meritSummaryGroups.length, 1);
  assert.strictEqual(page.data.meritSummaryFilteredGroups.length, 0);
  page.setData({ meritSummaryFilterDept: all, meritSummaryGroups: [{ clauseId: 'empty', members: [] }] });
  page.applyMeritSummaryFilters();
  assert.strictEqual(page.data.meritSummaryFilteredGroups.length, 1);
  assert.strictEqual(page.data.meritSummaryFilteredGroups[0].members.length, 0);

  await page.loadPublicationData('');
  assert.strictEqual(page.data.meritSummaryGroups.length, 0, '无活动时必须清空评优汇总');
  assert.deepStrictEqual(page.data.meritSummaryDeptOptions, ['全部'], '无活动时必须重置汇总筛选');

  console.log('评优汇总随活动与组织刷新测试通过');
}

run().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
