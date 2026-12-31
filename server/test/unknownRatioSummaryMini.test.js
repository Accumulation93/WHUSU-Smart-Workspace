'use strict';

const assert = require('assert');
const fs = require('fs');
const path = require('path');
const { roundScore } = require('../src/utils/helpers');

assert.strictEqual(roundScore(62.75 * 0.35), 21.963,
  '三位小数必须稳定四舍五入，不能被二进制浮点误差舍成 21.962');

let componentDefinition = null;
global.Component = definition => {
  componentDefinition = definition;
};
require('../../miniprogram/subpackages/scoring/pages/admin/components/unknownRatioSummary/unknownRatioSummary');
delete global.Component;

assert.strictEqual(componentDefinition.properties.rows, Array,
  '组件只接收合并后的问卷和活动明细，不再观察按规则拆分的原统计');
const { buildScoreDashboard } = require('../../miniprogram/utils/scoreDashboard');
const dashboard = require('../../miniprogram/locales/zh-CN/scoreDashboard');
const ratio = require('../../miniprogram/locales/zh-CN/scoringExtension').unknownRatio;
function panel(unknownRatio) {
  return buildScoreDashboard({
    mode: 'overview', stats: { totalMembers: 1, recordCount: 1, unknownRatio },
    rows: [{ expectedScorerCount: 1, submittedScorerCount: 1, finalScore: 73 }]
  }, dashboard, ratio).find(item => item.key === 'unknown');
}
const summary = {
  templates: [
    {
      summaryKey: 'template-a::policy-a',
      templateId: 'template-a',
      templateName: '01 学员评价学员问卷',
      recordCount: 10,
      unknownCount: 3,
      unknownEligibleCount: 20,
      recordsAboveRecordLimit: 0,
      scopes: [{ scopeType: 'scorer_total', maxPercent: 15, exceeded: false }]
    },
    {
      summaryKey: 'template-a::policy-b',
      templateId: 'template-a',
      templateName: '01 学员评价学员问卷',
      recordCount: 5,
      unknownCount: 1,
      unknownEligibleCount: 10,
      recordsAboveRecordLimit: 0,
      scopes: [{ scopeType: 'scorer_total', maxPercent: 15, exceeded: false }]
    },
    {
      summaryKey: 'template-b::policy-a',
      templateId: 'template-b',
      templateName: '02 职委评价学员问卷',
      recordCount: 20,
      unknownCount: 0,
      unknownEligibleCount: 0,
      recordsAboveRecordLimit: 0,
      scopes: []
    }
  ],
  policies: [
    {
      policyId: 'activity-policy',
      scopeType: 'scorer_activity_total',
      templateIds: [],
      maxPercent: 15,
      unknownCount: 4,
      unknownEligibleCount: 20,
      unknownPercent: 20,
      scorerCount: 2,
      violatingScorerCount: 1,
      exceeded: true
    },
    {
      policyId: 'rule-policy',
      scopeType: 'scorer_total',
      unknownCount: 4,
      unknownEligibleCount: 30,
      scorerCount: 5,
      violatingScorerCount: 2,
      recordsAboveLimit: 0,
      maxPercent: 15,
      exceeded: true
    }
  ]
};
const viewModel = panel(summary);
assert.strictEqual(viewModel.templateCount, 1);
assert.strictEqual(viewModel.headline, summary.templates[0].templateName);
assert.strictEqual(viewModel.details.length, 1,
  '同一种问卷按部门重复产生的规则行合并到主图，明细仅保留独立的活动累计');
const [activity] = viewModel.details;
assert.deepStrictEqual(viewModel.metrics.slice(0, 2).map(item => item.value), ['4', '30']);
assert.strictEqual(viewModel.percent, 13.33);
assert.deepStrictEqual(viewModel.limits, [],
  '规则内的单个评分人累计上限不能贴到问卷汇总占比上冒充同一统计范围');
assert.strictEqual(activity.progressPercent, 20);
assert.strictEqual(activity.sampleWarning, true);
assert.strictEqual(activity.value, '20%');
assert.strictEqual(activity.sample, dashboard.comparison.ratioSample(1, 2));
assert.strictEqual(activity.name, dashboard.unknownActivity);
assert.deepStrictEqual(activity.limits, [ratio.policy.summary.scorerActivityTotal({ maxPercent: 15 })]);
const merged = panel({
  templates: [
    { ...summary.templates[0], scopes: [
      { scopeType: 'all_scorers', maxPercent: 30 },
      { scopeType: 'scorer_category', maxPercent: 20 },
      { scopeType: 'record', maxPercent: 10 }
    ] },
    { ...summary.templates[1], scopes: [
      { scopeType: 'record', maxPercent: '10' },
      { scopeType: 'all_scorers', maxPercent: 20 },
      { scopeType: 'scorer_activity_total', maxPercent: 5 }
    ] }
  ]
});
assert.deepStrictEqual(merged.limits, ['单次评分表 ≤ 10%', '同类别累计 ≤ 20%', '全体累计 ≤ 20%', '全体累计 ≤ 30%']);
assert.deepStrictEqual(merged.details, []);
assert.strictEqual(merged.percent, 13.33);
assert.strictEqual(merged.value, '13.33%');
assert.strictEqual(viewModel.metrics.find(item => item.label === ratio.results.violationLabel).value, '3',
  '跨全部规则累计必须按单个评分人计入超限人数，不能重复写成整类评分人');

const root = path.resolve(__dirname, '..');
const componentSource = fs.readFileSync(
  path.join(root, 'src/modules/scoring/utils/scoreCalc.js'),
  'utf8'
);
assert(componentSource.includes('getActiveWeightMapByActivity')
  && componentSource.includes("currentTemplateWeights.get(fact.ruleId + '::' + template.templateId)")
  && componentSource.includes("weight === undefined ? template : { ...template, weight }"),
  '最终成绩必须按当前活动评分规则中的模板权重重新计算');
const miniRoot = path.resolve(root, '..', 'miniprogram');
const component = {
  data: { ...componentDefinition.data, count: 8 },
  setData(patch) { Object.assign(this.data, patch); },
  ...componentDefinition.methods
};
assert.strictEqual(component.data.preview, 2);
componentDefinition.pageLifetimes.resize.call(component, { size: { windowWidth: 520 } });
assert.strictEqual(component.data.preview, 4);
component.toggleTemplates();
assert.strictEqual(component.data.expanded, true);
componentDefinition.pageLifetimes.resize.call(component, { windowWidth: 519 });
assert.strictEqual(component.data.preview, 2);
assert.strictEqual(component.data.expanded, true);
component.toggleTemplates();
assert.strictEqual(component.data.expanded, false);
component.toggleTemplates();
componentDefinition.observers.rows.call(component);
assert.strictEqual(component.data.expanded, false);
const markup = fs.readFileSync(path.join(miniRoot, 'subpackages/scoring/pages/admin/components/unknownRatioSummary/unknownRatioSummary.wxml'), 'utf8');
assert(markup.includes('item.activity || expanded || item.position <= preview')
  && markup.includes('count > preview') && markup.includes('catchtap="toggleTemplates"')
  && markup.includes('wx:for="{{limits}}"') && !markup.includes('<scroll-view'),
  '活动累计和单模板上限常显，只有多余模板可展开，不在页面内嵌套滚动');
const summaryStyles = fs.readFileSync(path.join(miniRoot, 'subpackages/scoring/pages/admin/components/unknownRatioSummary/unknownRatioSummary.wxss'), 'utf8');
const toggleStyles = summaryStyles.split('.unknown-heading .ui-action-compact {')[1].split('}')[0];
assert(toggleStyles.includes('flex: none;') && toggleStyles.includes('width: auto;') && toggleStyles.includes('min-width: 0;'),
  '模板切换按钮须覆盖管理页次操作的半行最小宽度和自动拉伸');
const ruleSource = fs.readFileSync(
  path.join(miniRoot, 'subpackages/scoring/pages/admin/modules/ruleBehavior.js'),
  'utf8'
);
const resultSource = fs.readFileSync(
  path.join(miniRoot, 'subpackages/scoring/pages/admin/modules/resultBehavior.js'),
  'utf8'
);
assert(resultSource.includes('invalidateScoreResultsCache()')
  && ruleSource.includes('this.invalidateScoreResultsCache()'),
  '保存评分规则后必须让客户端结果缓存失效，返回结果页立即重新计算');
assert(ruleSource.includes('saveActivityUnknownRatioPolicy')
  && ruleSource.includes("this.callCloud('saveActivityUnknownRatioPolicy'"),
  '小程序必须能保存单个评分人跨本活动全部评分规则的累计上限');
const resultsWxml = fs.readFileSync(
  path.join(miniRoot, 'subpackages/scoring/pages/admin/adminWorkbenchContent.wxml'),
  'utf8'
);
assert.strictEqual(resultsWxml.split('<unknown-ratio-summary ').length - 1, 1);
assert(resultsWxml.includes('<unknown-ratio-summary wx:if="{{resultDashboard.panel.key === \'unknown\'}}" rows="{{resultDashboard.panel.details}}"')
  && !resultsWxml.includes('scoreResultsRaw.stats.unknownRatio'),
  '只在选中看板时挂载合并明细，移除看板外的独立统计');
assert(resultsWxml.includes('scoreResultsView.overviewVisibleRows')
  && resultsWxml.includes('bindscrolltolower="loadMoreOverviewRows"')
  && resultSource.includes('overviewRows.slice(0, this._overviewVisibleCount)'),
  '考核结果必须分批渲染，不能一次挂载数百张卡片');
assert(!resultsWxml.includes('0.04 * index'),
  '结果列表不得为数百张卡片逐个累加延迟动画');
const sharedScoringExtension = fs.readFileSync(
  path.join(root, '..', 'shared/locales/zh-CN/scoringExtension.js'),
  'utf8'
);
assert.strictEqual(ratio.policy.summary.scorerTotal({ maxPercent: 15 }), '每人本规则累计“不了解”比例 ≤ 15%');
assert.strictEqual(ratio.policy.summary.clauseAll({ maxPercent: 15 }), '每人对同一对象的“不了解”比例 ≤ 15%');
const fillCopy = ratio.fill;
assert.strictEqual(fillCopy.notScored, '不计分');
assert(fillCopy.scoreHelp.includes('只计入“不了解”比例')
  && fillCopy.scoreHelp.includes('不参与本题平均分的计算')
  && fillCopy.scoreHelp.includes('所有评分人都选了“不了解”，该对象的这道题就不计分')
  && fillCopy.scoreHelp.includes('不会用其他对象的分数补算')
  && !fillCopy.scoreHelp.includes('按 0 分计入')
  && !sharedScoringExtension.includes('本题按 0 分计入总分'),
  '“不了解”必须不计分，不能按0分计入');

console.log('“不了解”统计合并与规则权重即时刷新测试通过');
