'use strict';

const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('node:vm');
const test = require('node:test');

const publicationWxml = fs.readFileSync(path.resolve(__dirname, '../adminWorkbenchContent.wxml'), 'utf8');
const publicationWxss = fs.readFileSync(path.resolve(__dirname, '../adminWorkbenchStyles.wxss'), 'utf8');
assert.match(publicationWxml, /class="section-stack publication-relations" wx:if="\{\{activeTab === 'publications'\}\}"/);
assert.match(publicationWxss, /\.publication-relations \.selection-options-grid\s*\{[^}]*display:\s*grid/);
assert.match(publicationWxss, /\.publication-relations \.selection-options-grid \.selection-option-card\s*\{[^}]*min-height:\s*var\(--ui-field-control-height\)[^}]*border-radius:\s*var\(--ui-field-radius\)/);

const page = fs.readFileSync(path.resolve(__dirname, '../../../../workspace/pages/admin/admin.js'), 'utf8');
assert.match(page, /behaviors: \[require\('(?:\.\.\/){4}utils\/operationEvents'\)\.use\('[^']+'\), adminWorkbenchBehavior\]/);
const source = fs.readFileSync(path.resolve(__dirname, '../adminWorkbenchBehavior.js'), 'utf8');
const organizationReset = source.slice(
  source.indexOf('if (organizationChanged) {'),
  source.indexOf('this.clearScoreResultsState();')
);
assert.match(
  organizationReset,
  /publicationForm:\s*\{ id: '', activityId: '', activityName: '', isPublished: false \}/,
  '切换组织时必须清除上一个组织的公示活动选择'
);

const refresh = source.slice(
  source.indexOf('async _refreshActiveOrganizationTab'),
  source.indexOf('onOrgTap()')
);
assert.match(refresh, /publications:\s*\(\) => this\.loadPublicationActivityOptions\(\)/,
  '组织切换后公示入口必须使用本组织新加载的候选');

const switchTab = source.slice(
  source.indexOf('switchTab(e)'),
  source.indexOf('goPortal()')
);
assert.match(switchTab, /if \(tab === 'publications'\)\s*\{\s*this\.loadPublicationActivityOptions\(\)/,
  '公示页签重入使用同一个候选加载入口');

const behaviorFile = path.resolve(__dirname, '../modules/publicationBehavior.js');
const context = {
  module: { exports: {} },
  Behavior: definition => definition,
  require(name) {
    if (name.endsWith('/orgSession')) return {
      beginRequest: () => ({}), isRequestCurrent: page => page.requestCurrent,
      getSnapshot: () => ({ active:true }), isCurrent: snapshot => !!(snapshot && snapshot.active)
    };
    if (name.endsWith('/operationEvents') || name.includes('/locales/') || name.endsWith('/pickerList') || name.endsWith('/scoringObjectChoices')) {
      return require(path.resolve(path.dirname(behaviorFile), name));
    }
    return {};
  }
};
vm.runInNewContext(fs.readFileSync(behaviorFile, 'utf8'), context, { filename: behaviorFile });

function createPage(previousActivityId, list, currentActivityId) {
  const calls = [];
  const workbench = {
    ...context.module.exports.methods,
    requestCurrent: true,
    data: {
      authorizationEnforced: true,
      publicationForm: { id: 'old-publication', activityId: previousActivityId, activityName: '', isPublished: true }
    },
    setData(patch) { Object.assign(this.data, patch); },
    async callCloud(name) {
      calls.push(name);
      assert.strictEqual(name, 'listScorePublicationActivities');
      return { status: 'success', list, currentActivityId };
    }
  };
  return { workbench, calls };
}

test('候选重载保留获准的历史活动，组织切换后先绑定本组织选择再读公示', async () => {
  for (const [previous, expected] of [['history', 'history'], ['other-organization', 'current']]) {
    const { workbench, calls } = createPage(previous, [
      { id: 'current', name: '当前活动', canOpen: true },
      { id: 'history', name: '历史活动', canOpen: true }
    ], 'current');
    workbench.loadPublicationData = function(activityId) {
      assert.strictEqual(this.data.publicationForm.activityId, activityId);
      assert.strictEqual(this.data.publicationForm.id, '');
      assert.strictEqual(this.data.publicationForm.isPublished, false);
      calls.push(activityId);
    };
    await workbench.loadPublicationActivityOptions();
    assert.deepStrictEqual(calls, ['listScorePublicationActivities', expected]);
  }
});

test('只允许新建或导出时会绑定活动，且不读取公示详情', async () => {
  for (const action of ['canCreate', 'canExport']) {
    const { workbench, calls } = createPage('other-organization', [
      { id: 'permitted', name: '获准操作的活动', canOpen: false, [action]: true }
    ], 'other-organization');
    await workbench.loadPublicationActivityOptions();
    assert.deepStrictEqual(calls, ['listScorePublicationActivities']);
    assert.strictEqual(workbench.data.publicationForm.activityId, 'permitted');
    assert.strictEqual(workbench.data.publicationCanCreate, action === 'canCreate');
    assert.strictEqual(workbench.data.publicationAccess.export, action === 'canExport');
  }
});

const ruleControls = {};
const { walkElements } = require('../../../../../../scripts/lib/wxmlElements');
const scope = publicationWxml.slice(publicationWxml.indexOf('class="section-stack publication-relations"'));
walkElements(scope, (node, parents) => {
  const key = node.attrs.bindtap || node.attrs.bindchange;
  if (key) ruleControls[key] = [...parents, node].map(part => part.attrs['wx:if']).filter(Boolean);
});

for (const kind of ['View','Merit']) test(kind + ' 公示规则空列表、筛空、重载、换活动和只读权限互不污染', async () => {
  const { workbench: p } = createPage('a', [], 'a');
  const key = 'pub' + kind + 'Rule';
  const toggle = 'toggleSelectAllPub' + kind + 'Rules';
  const reverse = 'reverseSelectPub' + kind + 'Rules';
  const filter = 'onPub' + kind + 'RuleFilterChange';
  const visible = action => ruleControls[action].every(exp => vm.runInNewContext(exp.slice(2,-2), p.data));
  const forms = {pubViewRuleForm:{},pubMeritRuleForm:{}};
  Object.assign(p.data,forms,{ loadingMap:{}, publicationActivityOptions:['a','b'].map(id => ({id,canOpen:true})),
    actionCapabilities:{'scoring.publications.update':true,'scoring.publications.delete':true} });
  let rows = [], access = {update:true}, opened = 0;
  p.callCloud = async (name, {activityId}) => ({ status:'success',publication:{id:activityId,activityId},access,
    [kind === 'View' ? 'viewRules':'meritRules']:rows });
  p.setLoading = (field,busy) => { p.data.loadingMap[field]=busy; };
  p.loadMeritListSummary = async () => {};
  p.startNewPubViewRule = p.startNewPubMeritRule = () => { opened++; };
  const select = (field,value) => p[filter]({ currentTarget:{dataset:{field}},detail:{value} });
  await p.loadPublicationData('a');
  assert.equal(visible('startNewPub'+kind+'Rule'),true);
  for (const action of [toggle, reverse, filter, 'batchSavePub'+kind+'Rules']) assert.equal(visible(action),false,action);
  p[toggle](); p[reverse]();
  assert.equal(p.data[key+'AllSelected'],false);
  rows = ['1','2'].map(id=>({id,granteeDepartment:'D'+id,granteeIdentity:'I'+id}));
  await p.loadPublicationData('a');
  assert.equal(visible(toggle),true);
  select('department',1);
  p[toggle]();
  assert.deepEqual(Object.keys(p.data[key+'SelectedIds']),['1']);
  select('identity',2);
  assert.equal(visible(filter),true);
  assert.equal(visible(toggle),false);
  assert.equal(visible(reverse),false);
  p[reverse]();
  assert.equal(p.data[key+'AllSelected'],false);
  await p.loadPublicationData('a');
  assert.equal(p.data[key+'ListView'].length,0);
  select('identity',0);
  assert.equal(p.data[key+'ListView'].length,1);
  assert.equal(visible(toggle),true);
  access = {delete:true};
  opened = 0;
  p.data.publicationForm.activityId='b';
  await p.loadPublicationData('b');
  assert.equal(opened,0);
  assert.equal(p.data[key+'ListView'].length,2);
  assert.equal(visible(toggle),true);
  p[toggle]();
  assert.equal(p.data[key+'AllSelected'],true);
  access = {};
  await p.loadPublicationData('b');
  assert.equal(opened,0);
  assert.equal(visible(toggle),false);
  assert.equal(visible(filter),true);
  p[toggle]();p[reverse]();
  assert.deepEqual(Object.keys(p.data[key+'SelectedIds']),[]);
  p.data.publicationLoadFailed = true;
  assert.equal(visible(filter),false);
});
