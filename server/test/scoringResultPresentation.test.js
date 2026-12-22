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
