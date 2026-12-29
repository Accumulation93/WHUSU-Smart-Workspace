'use strict';

const assert = require('assert');
const fs = require('fs');
const path = require('path');
process.env.DB_USER ||= 'test-only';
process.env.DB_PASSWORD ||= 'test-only';

const {
  calculateTemplateAnswer,
  validateUnknownRatio,
  buildUnknownRatioSummary,
  buildAggregationPolicySignature
} = require('../src/modules/scoring/utils/scoreCalc');
const {
  canonicalizeCalculationSnapshot,
  isCanonicalCalculationSnapshot,
  QUESTION_WEIGHT_CALCULATION_SNAPSHOT_VERSION,
  UNKNOWN_RATIO_POLICY_CALCULATION_SNAPSHOT_VERSION
} = require('../src/modules/scoring/utils/calculationSnapshotSchema');
const {
  validateCalculationPolicySignature
} = require('../src/modules/scoring/utils/calculationSnapshotSignature');

const template = {
  templateId: 'template-1',
  templateName: '评分模板',
  weight: 1,
  sortOrder: 1,
  calculationMethod: 'weighted_average',
  trimHighCount: 0,
  trimLowCount: 0,
  unknownRatioRules: [
    { scopeType: 'record', maxPercent: 40 },
    { scopeType: 'scorer_category', maxPercent: 50 },
    { scopeType: 'all_scorers', maxPercent: 25 }
  ],
  questions: [
    { id: 'q1', questionIndex: 1, globalQuestionIndex: 1, question: '第一题', scoreLabel: '', minValue: 0, startValue: 0, maxValue: 10, stepValue: 1, weight: 2, allowUnknown: true },
    { id: 'q2', questionIndex: 2, globalQuestionIndex: 2, question: '第二题', scoreLabel: '', minValue: 0, startValue: 0, maxValue: 10, stepValue: 1, weight: 1, allowUnknown: true }
  ]
};

const calculation = calculateTemplateAnswer(template, new Map([
  [1, { score: 4, isUnknown: false }],
  [2, { score: 0, isUnknown: true }]
]), QUESTION_WEIGHT_CALCULATION_SNAPSHOT_VERSION);

assert.deepStrictEqual(calculation, {
  score: 8,
  unknownCount: 1,
  unknownEligibleCount: 2,
  unknownPercent: 50
});
assert.strictEqual(validateUnknownRatio(template, calculation, 'record').scopeType, 'record');

const snapshot = canonicalizeCalculationSnapshot({
  version: 5,
  capturedAt: '2026-12-13 00:00:00',
  activityId: 'activity-1',
  participantGranularity: 'assignment',
  templateConfigSignature: 'v3:template',
  scorer: { participantId: 'scorer', subjectKey: 'assignment:scorer', personId: 'person-1', assignmentId: 'scorer', context: {} },
  target: { participantId: 'target', subjectKey: 'assignment:target', personId: 'person-2', assignmentId: 'target', context: {} },
  rule: {
    id: 'rule', scorerDepartmentId: 'department', scorerIdentityCategoryId: 'identity',
    allowSelfAssessment: false, natureIds: null
  },
  clause: {
    id: 'clause', scopeType: 'all_people', targetIdentityCategoryId: '',
    requireAllComplete: false, requiredTargets: [], natureIds: null,
    objectIds: [], groupNames: []
  },
  templates: [template]
});
assert.strictEqual(snapshot.version, QUESTION_WEIGHT_CALCULATION_SNAPSHOT_VERSION);
assert.strictEqual(isCanonicalCalculationSnapshot(snapshot), true);
assert.strictEqual(validateCalculationPolicySignature(snapshot, snapshot.calculationPolicySignature), true);
assert.strictEqual(snapshot.templates[0].questions[0].weight, 2);
assert.strictEqual(snapshot.templates[0].unknownRatioRules.length, 3);

const policySnapshot = canonicalizeCalculationSnapshot({
  ...snapshot,
  version: UNKNOWN_RATIO_POLICY_CALCULATION_SNAPSHOT_VERSION,
  rule: {
    ...snapshot.rule,
    unknownRatioPolicies: [
      { policyId: 'policy-clause', scopeType: 'clause_all', clauseId: 'clause', templateIds: ['template-1'], maxPercent: 40 },
      { policyId: 'policy-total', scopeType: 'scorer_total', clauseId: '', templateIds: ['template-1', 'template-other'], maxPercent: 25 },
      { policyId: 'policy-activity', scopeType: 'scorer_activity_total', clauseId: '', templateIds: [], maxPercent: 15 }
    ]
  }
});
assert.strictEqual(policySnapshot.version, UNKNOWN_RATIO_POLICY_CALCULATION_SNAPSHOT_VERSION);
assert.strictEqual(policySnapshot.templates[0].unknownRatioRules.length, 0,
  '新版快照的规则来源必须是评分规则，模板只保留题目');
assert.strictEqual(policySnapshot.rule.unknownRatioPolicies.length, 3);
assert.strictEqual(isCanonicalCalculationSnapshot(policySnapshot), true);
assert.strictEqual(validateCalculationPolicySignature(policySnapshot, policySnapshot.calculationPolicySignature), true);
assert.strictEqual(
  buildAggregationPolicySignature(policySnapshot),
  buildAggregationPolicySignature({
    ...policySnapshot,
    rule: {
      ...policySnapshot.rule,
      unknownRatioPolicies: []
    }
  }),
  '仅修改“不了解”上限不能拆开同一目标成绩的分数聚合'
);
assert.strictEqual(require('../src/modules/scoring/utils/scoreCalc').validateCalculationSnapshot({
  calculation_context_snapshot: policySnapshot,
  template_config_signature: policySnapshot.templateConfigSignature
}, 'activity-1').ok, true, '评分人累计范围可以包含其他条款中的模板');

const ratioSummary = buildUnknownRatioSummary([
  {
    templateId: 'template-1', templateName: '评分模板',
    unknownRatioRules: [{ scopeType: 'all_scorers', maxPercent: 25 }],
    scorerGroupKey: 'department::identity', unknownScorerCategoryKey: 'department::identity',
    unknownScorerDepartment: '部门', unknownScorerIdentity: '身份类别',
    unknownCount: 1, unknownEligibleCount: 4, recordCount: 1
  },
  {
    templateId: 'template-1', templateName: '评分模板',
    unknownRatioRules: [{ scopeType: 'all_scorers', maxPercent: 25 }],
    scorerGroupKey: 'department::identity', unknownScorerCategoryKey: 'department::identity',
    unknownScorerDepartment: '部门', unknownScorerIdentity: '身份类别',
    unknownCount: 0, unknownEligibleCount: 4, recordCount: 1
  }
]);
assert.strictEqual(ratioSummary.templates[0].unknownPercent, 12.5);
assert.strictEqual(ratioSummary.templates[0].scopes[0].actualCount, 1);

const root = path.resolve(__dirname, '..');
const migration = fs.readFileSync(
  path.join(root, 'db/deploy/20261213110000_scoring_unknown_answers.sql'),
  'utf8'
);
assert(migration.includes('score_unknown_ratio_rules'));
assert(migration.includes("scope_type VARCHAR(32)"));
assert(migration.includes("is_unknown TINYINT(1)"));
assert(migration.includes('information_schema.COLUMNS'), '列迁移必须按信息架构幂等判断');
assert(migration.includes('CREATE TABLE IF NOT EXISTS score_unknown_ratio_rules'));
assert((migration.match(/DROP TRIGGER IF EXISTS/g) || []).length >= 3);
const policyMigration = fs.readFileSync(
  path.join(root, 'db/deploy/20261216103000_scoring_unknown_ratio_policies.sql'),
  'utf8'
);
assert(policyMigration.includes('CREATE TABLE IF NOT EXISTS score_unknown_ratio_policies'));
assert(policyMigration.includes('clause_template_configs'));
assert(policyMigration.includes("scope_type IN ('scorer_category', 'all_scorers')"));
assert((policyMigration.match(/DROP TRIGGER IF EXISTS/g) || []).length >= 3);
const scoringSource = fs.readFileSync(path.join(root, 'src/modules/scoring/routes/scoring.js'), 'utf8');
assert(scoringSource.includes('enforceAggregateUnknownRatios'));
assert(scoringSource.includes('enforceScorerTotalUnknownRatios'));
assert(scoringSource.includes("scopeType === 'scorer_total'"));
assert(scoringSource.includes('currentStats.unknownCount <= plan.previousRecordCount'),
  '规则收紧后应允许补充正常答案降低累计比例');
assert(scoringSource.includes("SELECT id FROM rate_target_rules WHERE id = ? AND org_id = ? FOR UPDATE"),
  '累计比例检查前必须锁定评分人规则，避免并发提交共同超额');
assert(scoringSource.includes('scoreRecordModel.getScorerActivityCalculationBatch')
  && !scoringSource.includes('scoreRecordModel.getRuleCalculationBatch'),
  '两种累计限制必须按本人分批读取，不能扫描同规则全部评分人的答卷');
assert(scoringSource.includes('const batchSize = 256'),
  '历史累计统计的分批读取规模必须保持有界');
assert(scoringSource.includes('safeString(validation.snapshot.scorer.subjectKey) !== safeString(scorerSubjectKey)'),
  '单个评分人累计限制必须只统计当前评分人本人的历史记录，不能汇总整类评分人');
assert(!scoringSource.includes('selectedInfoByCount'),
  '不同模板不能仅按题目数量推断“不了解”可选题数');
assert(!scoringSource.includes('unknownRatioRuleModel.getByTemplateIds'));
assert(scoringSource.includes('policiesForClause(ruleFull'));
const scoreCalcSource = fs.readFileSync(path.join(root, 'src/modules/scoring/utils/scoreCalc.js'), 'utf8');
assert.strictEqual(calculateTemplateAnswer(template, new Map([[1, 4], [2, 3]]),
  QUESTION_WEIGHT_CALCULATION_SNAPSHOT_VERSION).score, 11, '逐题权重必须在求和前乘入');
assert(scoreCalcSource.includes('unknownRatioSummary'));
const copySource = fs.readFileSync(path.join(root, 'src/core/models/scoringTemplateCopy.js'), 'utf8');
assert(copySource.includes('allow_unknown'));
assert(!copySource.includes('replaceForTemplate'));
const scoringTemplateCopy = require('../src/core/models/scoringTemplateCopy');
const copied = scoringTemplateCopy.normalize({
  name: '复制模板',
  description: '',
  unknownRatioRules: [{ scopeType: 'scorer_category', maxPercent: 30 }],
  questions: [{
    question: '题目', scoreLabel: '', weight: 2, allowUnknown: true,
    minValue: 0, startValue: 0, maxValue: 10, stepValue: 1
  }]
});
assert.strictEqual(copied.questions[0].weight, 2);
assert.strictEqual(copied.questions[0].allowUnknown, true);
assert.strictEqual(copied.unknownRatioRules, undefined, '复制评分模板不得再携带比例限制');
const templateRouteSource = fs.readFileSync(path.join(root, 'src/modules/scoring/routes/templates.js'), 'utf8');
assert(!templateRouteSource.includes('unknownRatioRuleModel.replaceForTemplate'));
assert(!templateRouteSource.includes('req.body.unknownRatioRules'));
const templateAuthorizationSource = fs.readFileSync(
  path.join(root, 'src/modules/scoring/models/scoreTemplateAuthorization.js'),
  'utf8'
);
assert(!templateAuthorizationSource.includes('score_unknown_ratio_rules'));
const rulesRouteSource = fs.readFileSync(path.join(root, 'src/modules/scoring/routes/rules.js'), 'utf8');
assert(rulesRouteSource.includes('unknownRatioPolicyModel.replaceForRule'));
assert(rulesRouteSource.includes('normalizeClauseUnknownRatioPolicies'));
assert(rulesRouteSource.includes('scorerUnknownRatioPolicy'));
assert(rulesRouteSource.includes("router.post('/saveActivityUnknownRatioPolicy'"));
const unknownRatioPolicyModel = require('../src/modules/scoring/models/unknownRatioPolicy');
const longPolicyKey = unknownRatioPolicyModel.buildPolicyKey(
  'a'.repeat(64), '', 'scorer_total', ['b'.repeat(64), 'c'.repeat(64)]
);
assert.strictEqual(longPolicyKey.length, 64);
assert.notStrictEqual(
  longPolicyKey,
  unknownRatioPolicyModel.buildPolicyKey(
    'a'.repeat(64), '', 'scorer_total', ['b'.repeat(64)]
  ),
  '策略键必须同时区分规则、范围与模板集合'
);
const miniRuleUtils = require('../../miniprogram/subpackages/scoring/pages/admin/modules/adminUtils');
const policyForm = {
  ...miniRuleUtils.emptyRuleForm(),
  clauseScope: 'all_people',
  clauseTemplateConfigs: [
    miniRuleUtils.createTemplateConfig({ templateId: 'template-a', templateName: '模板甲', sortOrder: 1 }),
    miniRuleUtils.createTemplateConfig({ templateId: 'template-b', templateName: '模板乙', sortOrder: 2 })
  ],
  clauseUnknownRatioMaxPercent: '25',
  clauseUnknownRatioSubsetPolicies: [{
    templateIds: ['template-a'],
    maxPercent: '10.5'
  }]
};
const builtPolicyClause = miniRuleUtils.buildRuleClausesForSave(policyForm);
assert.strictEqual(builtPolicyClause.ok, true);
assert.deepStrictEqual(builtPolicyClause.clauses[0].unknownRatioPolicies, [
  { scopeType: 'clause_all', templateIds: ['template-a', 'template-b'], maxPercent: 25 },
  { scopeType: 'clause_templates', templateIds: ['template-a'], maxPercent: 10.5 }
]);
const duplicatePolicyClause = miniRuleUtils.buildRuleClausesForSave({
  ...policyForm,
  clauseUnknownRatioSubsetPolicies: [{ templateIds: ['template-b', 'template-a'], maxPercent: '20' }]
});
assert.strictEqual(duplicatePolicyClause.ok, false);
assert.strictEqual(
  duplicatePolicyClause.message,
  require('../../shared/locales/zh-CN/scoringExtension').unknownRatio.policy.validation.duplicate
);
const invalidDecimalPolicy = miniRuleUtils.buildRuleClausesForSave({
  ...policyForm,
  clauseUnknownRatioMaxPercent: '20.123'
});
assert.strictEqual(invalidDecimalPolicy.ok, false);
assert.strictEqual(miniRuleUtils.buildScorerUnknownRatioPolicy('30.25').policy.maxPercent, 30.25);
assert.strictEqual(miniRuleUtils.buildScorerUnknownRatioPolicy('').policy, null);
const scorePageSource = fs.readFileSync(
  path.join(root, '../miniprogram/subpackages/scoring/pages/score/score.wxml'),
  'utf8'
);
assert(scorePageSource.includes('bindtap="toggleUnknown"') || scorePageSource.includes('catchtap="toggleUnknown"'));
assert(scorePageSource.includes('unknownRatio.fill.selected'));

console.log('评分逐题权重、不了解答案与三类累计比例规则测试通过');
