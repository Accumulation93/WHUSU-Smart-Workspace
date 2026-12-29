'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

let behaviorDefinition = null;
global.Behavior = definition => {
  behaviorDefinition = definition;
  return definition;
};
require('../../miniprogram/subpackages/scoring/pages/admin/modules/resultBehavior');
delete global.Behavior;

assert(behaviorDefinition && behaviorDefinition.methods.applyScoreResultFilters,
  '结果页必须保留统一的筛选与排序入口');

const instance = {
  data: {
    resultTargetKind: 'person',
    resultFilters: {
      department: '',
      identity: '',
      workGroup: '',
      groupName: '',
      sourceType: '',
      viewMode: 'overview',
      sortMode: 'score_desc'
    },
    scoreResultsRaw: {
      overviewRows: [
        { id: 'no-score-missing', targetId: 'no-score-missing', name: '缺评成员', hasFinalScore: false, finalScore: null, finalScoreStatus: 'evaluations_incomplete', expectedWeightTotal: 1, missingComponentCount: 1, expectedScorerCount: 2, submittedScorerCount: 1 },
        { id: 'scored', targetId: 'scored', name: '有成绩成员', hasFinalScore: true, finalScore: 86.5, expectedScorerCount: 2, submittedScorerCount: 2 }
      ],
      calculationRows: [],
      detailRows: [],
      recordRows: [],
      completionBoards: { departments: [] }
    }
  },
  setData(patch) {
    this.data = { ...this.data, ...patch };
  }
};
behaviorDefinition.methods.applyScoreResultFilters.call(instance);
const rows = instance.data.scoreResultsView.overviewRows;
assert.equal(rows[0].id, 'scored', '无有效成绩必须排在有效成绩之后，不能按 0 分参与排序');
const noScoreMissing = rows.find(row => row.id === 'no-score-missing');
assert.equal(noScoreMissing.finalScoreDisplay, '暂无有效成绩');
assert.equal(noScoreMissing.noFinalScoreReason, '还有 1 份评价缺少有效评分。');
assert.equal(noScoreMissing.rankDisplay, '—', '无有效成绩不得占用名次和奖牌');

const adminUtils = require('../../miniprogram/subpackages/scoring/pages/admin/modules/adminUtils');
const valid = adminUtils.buildPendingTemplateConfigForSave({
  clauseTemplateId: 'template-1',
  clauseTemplateName: '模板',
  clauseTemplateWeight: '0.4',
  clauseTemplateConfigs: []
});
assert.equal(valid.status, 'ready');
assert.equal(valid.config.weight, '0.4');
for (const weight of ['0', '-0.1', 'abc']) {
  const invalid = adminUtils.buildPendingTemplateConfigForSave({
    clauseTemplateId: 'template-1',
    clauseTemplateName: '模板',
    clauseTemplateWeight: weight,
    clauseTemplateConfigs: []
  });
  assert.equal(invalid.status, 'invalid', '模板权重应拒绝零、负数或非数字：' + weight);
  assert(invalid.message.includes('大于 0'), '权重校验必须说明必须大于 0');
}
for (const weight of ['0.4', '1.01', '40', '60']) {
  const valid = adminUtils.buildPendingTemplateConfigForSave({
    clauseTemplateId: 'template-1',
    clauseTemplateName: '模板',
    clauseTemplateWeight: weight,
    clauseTemplateConfigs: []
  });
  assert.equal(valid.status, 'ready', '模板权重不限制在 0 到 1 之间：' + weight);
}

const root = path.resolve(__dirname, '../..');
const rulesRoute = fs.readFileSync(path.join(root, 'server/src/modules/scoring/routes/rules.js'), 'utf8');
const webForm = fs.readFileSync(path.join(root, 'web/src/runtime/scoringRuleForm.js'), 'utf8');
const workbenchWxml = fs.readFileSync(path.join(root, 'miniprogram/subpackages/scoring/pages/admin/adminWorkbenchContent.wxml'), 'utf8');
assert(rulesRoute.includes('weight <= 0')
  && !rulesRoute.includes('weight > 1')
  && webForm.includes('weight <= 0')
  && !webForm.includes('weight > 1'),
  '服务端与网页评分规则保存只要求模板权重大于 0，不再限制最大值');
assert(workbenchWxml.includes('scoringExtension.templateWeightHelp'),
  '评分规则编辑页必须直接说明 0.4 代表 40%');

// 任务完成情况按评分岗位统计。视图切换后的旧对象数量不能被重新标为评分人。
const totals = workbenchWxml.slice(workbenchWxml.indexOf('<view class="stats-grid stats-grid-summary">'),
  workbenchWxml.indexOf('<unknown-ratio-summary summary="{{scoreResultsRaw.stats.unknownRatio}}"'));
const template = require('node:vm');
const tokenizer = {};
const audit = fs.readFileSync(path.join(root, 'scripts/ui-audit.js'), 'utf8');
template.runInNewContext(audit.slice(audit.indexOf('function tokenizeWxml('), audit.indexOf('function scanWxml(')), tokenizer);
const tokens = Array.from(tokenizer.tokenizeWxml(totals));
const localeCopy = require('../../miniprogram/locales/zh-CN/generated/subpackages/scoring/pages/admin/admin');
const scoringExtension = require('../../miniprogram/locales/zh-CN/scoringExtension');
const dashboardLabels = require('../../miniprogram/locales/zh-CN/scoreDashboard');
function summaryLabels(resultTargetKind, viewMode) {
  const context = { localeCopy, scoringExtension, dashboardLabels, resultTargetKind, resultFilters: { viewMode } };
  const evaluate = value => template.runInNewContext('(' + value + ')', context);
  return tokens.flatMap(({ raw }, index) => {
    if (!raw.includes('class="stat-card"')) return [];
    const condition = raw.split('wx:if="{{')[1];
    if (condition && !evaluate(condition.split('}}"')[0])) return [];
    const label = tokens[index + 1];
    assert.ok(label.raw.includes('class="stat-label"'));
    const expression = totals.slice(label.index + label.raw.length, tokens[index + 2].index);
    return [evaluate(expression.slice(2, -2))];
  });
}
for (const kind of ['person', 'object']) {
  assert.deepEqual(summaryLabels(kind, 'completion'), [dashboardLabels.scorerTotal, dashboardLabels.scorerDone]);
  assert.deepEqual(summaryLabels(kind, 'overview'), [
    kind === 'object' ? scoringExtension.objectTotal : dashboardLabels.targetTotal,
    kind === 'object' ? scoringExtension.objectScored : dashboardLabels.targetScored,
    localeCopy.copy_4b11a94d96, dashboardLabels.scoringCompleted
  ]);
}
instance.data.resultFilters.viewMode = 'completion';
instance.data.scoreResultsRaw.stats = { totalMembers: 17 };
// 只模拟微信会话存储。请求是否仍有效由小程序实际使用的 orgSession 判定。
const orgSession = require('../../miniprogram/utils/orgSession');
const previousWx = global.wx;
global.wx = {
  getStorageSync(key) {
    if (key === 'authSession') return { orgId: 'org', contextId: 'admin', role: 'admin', version: 1 };
  }
};
try {
  const departmentRead = orgSession.beginRequest(instance, 'departmentScorers');
  const scorerRead = orgSession.beginRequest(instance, 'scorerTargetPopup');
  const otherRead = orgSession.beginRequest(instance, 'activities');
  assert(orgSession.isRequestCurrent(instance, departmentRead));
  assert(orgSession.isRequestCurrent(instance, scorerRead));
  behaviorDefinition.methods.resetCurrentResultRows.call(instance);
  assert.equal(orgSession.isRequestCurrent(instance, departmentRead), false);
  assert.equal(orgSession.isRequestCurrent(instance, scorerRead), false);
  assert(orgSession.isRequestCurrent(instance, otherRead));
} finally {
  if (previousWx === undefined) delete global.wx;
  else global.wx = previousWx;
}
assert.equal(instance.data.scoreResultsRaw.stats.totalMembers, undefined);

const resultPanelTokens = Array.from(tokenizer.tokenizeWxml(workbenchWxml));
const exportsPanel = resultPanelTokens.filter(token => token.raw.includes('class="edit-box result-export-actions"'));
assert.equal(exportsPanel.length, 1);
const reportButtons = resultPanelTokens.filter(token => token.raw.includes('bindtap="exportScoreResultsUnified"'));
assert.equal(reportButtons.length, 3);
for (const button of reportButtons) {
  const report = button.raw.split('data-report="')[1].split('"')[0];
  const disabled = button.raw.split('disabled="{{')[1].split('}}"')[0];
  const check = (results, exporting) => template.runInNewContext(disabled, { loadingMap: { results, ['export_' + report]: exporting } });
  assert.equal(check(true, false), true, '读取筛选范围时暂停导出');
  assert.equal(check(false, true), true, '导出期间不可重复提交');
  assert.equal(check(false, false), false, '读取完成后恢复导出');
}
for (const canExportScoreResults of [false, true]) {
  for (const canExportScoreTasks of [false, true]) {
    const grants = { canExportScoreResults, canExportScoreTasks };
    const visible = tag => template.runInNewContext(tag.raw.split('wx:if="{{')[1].split('}}"')[0], grants);
    assert.equal(visible(exportsPanel[0]), canExportScoreResults || canExportScoreTasks);
    const shown = reportButtons.filter(visible).map(tag => tag.raw.split('data-report="')[1].split('"')[0]);
    assert.deepEqual(shown, [...(canExportScoreResults ? ['overview', 'detail'] : []),
      ...(canExportScoreTasks ? ['completion'] : [])]);
  }
}
const departmentHeading = resultPanelTokens.findIndex(token => token.raw.includes('class="list-card"')
  && token.raw.includes("wx:if=\"{{resultFilters.viewMode === 'completion'}}\""));
assert.notEqual(departmentHeading, -1, '必须保留评分任务的部门列表');
const title = resultPanelTokens[departmentHeading + 1];
assert.ok(title.raw.includes('class="list-title"'), '部门列表需要独立标题');
assert.equal(workbenchWxml.slice(title.index + title.raw.length, resultPanelTokens[departmentHeading + 2].index).trim(),
  '{{localeCopy.copy_1a978b0d52}}');

const webRow = fs.readFileSync(path.join(root, 'web/src/components/ScoringResultRow.vue'), 'utf8');
assert(webRow.includes("extension.unknownRatio.results.noFinalScore")
  && webRow.includes('hasFinalScore'),
  '网页结果卡不得把无有效成绩显示成 0.000');
const resultPanel = fs.readFileSync(path.join(root, 'web/src/components/AdminResultPanel.vue'), 'utf8');
const resultBehaviorSource = fs.readFileSync(path.join(root, 'miniprogram/subpackages/scoring/pages/admin/modules/resultBehavior.js'), 'utf8');
assert(resultPanel.includes('result-no-score-reason')
  && resultPanel.includes('evaluationsIncomplete'),
  '网页结果卡必须说明缺少有效评分');
assert(!resultBehaviorSource.includes('weightTotalInvalid')
  && !resultPanel.includes('weightTotalInvalid'),
  '两端不得再把权重合计不足 100%列为无成绩原因');
assert(resultBehaviorSource.includes("result.status === 'too_large'")
  && resultBehaviorSource.includes('scoringExtension.exportTooLarge')
  && resultBehaviorSource.includes('showCancel: false'),
  '小程序导出超限时必须完整说明行数、上限和处理方式，不能只显示会被截断的短提示');
assert(resultPanel.includes("result?.status === 'too_large'")
  && resultPanel.includes('extension.exportTooLarge'),
  '网页导出超限时必须显示同样的行数、上限和处理方式');

console.log('评分结果缺少有效评分说明、排序与模板权重校验测试通过');
