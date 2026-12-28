'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
process.env.DB_USER ||= 'test-only';
process.env.DB_PASSWORD ||= 'test-only';

const scoreOptions = require('../src/modules/scoring/utils/scoringScoreOptions');
const {
  canonicalizeCalculationSnapshot,
  isCanonicalCalculationSnapshot,
  SCORE_OPTIONS_CALCULATION_SNAPSHOT_VERSION
} = require('../src/modules/scoring/utils/calculationSnapshotSchema');
const { validateCalculationPolicySignature } = require('../src/modules/scoring/utils/calculationSnapshotSignature');
const adminUtils = require('../../miniprogram/subpackages/scoring/pages/admin/modules/adminUtils');

const parsed = scoreOptions.parseScoreStepInput('0， 2,3，5,8');
assert.equal(parsed.ok, true);
assert.equal(parsed.mode, 'options');
assert.deepEqual(parsed.scoreOptions, [0, 2, 3, 5, 8]);
assert.deepEqual([parsed.minValue, parsed.startValue, parsed.maxValue, parsed.stepValue], [0, 0, 8, 1]);
assert.equal(scoreOptions.parseScoreStepInput('0,0,2').ok, false);
assert.equal(scoreOptions.parseScoreStepInput('0,2,3.456').ok, false);
assert.equal(scoreOptions.parseScoreStepInput('1').mode, 'continuous');
assert.equal(scoreOptions.parseScoreStepInput('0,2').ok, true);
assert.equal(scoreOptions.scoreMatchesOptions(3, [0, 2, 3, 5, 8]), true);
assert.equal(scoreOptions.scoreMatchesOptions(4, [0, 2, 3, 5, 8]), false);

const formQuestion = adminUtils.normalizeTemplateQuestionForForm({
  question: '工作质量', minValue: 0, startValue: 0, maxValue: 8, stepValue: 1,
  scoreOptions: [0, 2, 3, 5, 8]
});
assert.equal(formQuestion.scoreInput, '0,2,3,5,8');
assert.equal(formQuestion.scoreMode, 'options');
assert.equal(formQuestion.scoreOptionsPreview, '可选分数：0、2、3、5、8');
const updatedQuestion = adminUtils.createEmptyQuestion();
adminUtils.applyTemplateQuestionScoreInput(updatedQuestion, '0，2， 3，5，8');
assert.deepEqual(updatedQuestion.scoreOptions, [0, 2, 3, 5, 8]);
assert.equal(updatedQuestion.maxValue, '8');
assert.equal(updatedQuestion.scoreOptionsPreview, '可选分数：0、2、3、5、8');

const template = {
  templateId: 'template-discrete', templateName: '离散评分', weight: 1, sortOrder: 1,
  calculationMethod: 'weighted_average', trimHighCount: 0, trimLowCount: 0, unknownRatioRules: [],
  questions: [{
    id: 'q-discrete', questionIndex: 1, globalQuestionIndex: 1, question: '工作质量',
    scoreLabel: '', minValue: 0, startValue: 0, maxValue: 8, stepValue: 1,
    scoreOptions: [0, 2, 3, 5, 8], weight: 1, allowUnknown: true
  }]
};
const snapshot = canonicalizeCalculationSnapshot({
  version: SCORE_OPTIONS_CALCULATION_SNAPSHOT_VERSION,
  capturedAt: '2026-12-15 00:00:00', activityId: 'activity-1', participantGranularity: 'assignment',
  templateConfigSignature: 'v3:template',
  scorer: { participantId: 'scorer', subjectKey: 'assignment:scorer', personId: 'person-1', assignmentId: 'scorer', context: {} },
  target: { participantId: 'target', subjectKey: 'assignment:target', personId: 'person-2', assignmentId: 'target', context: {} },
  rule: { id: 'rule', scorerDepartmentId: '', scorerIdentityCategoryId: '', allowSelfAssessment: false, natureIds: null },
  clause: { id: 'clause', scopeType: 'all_people', targetIdentityCategoryId: '', requireAllComplete: false,
    requiredTargets: [], natureIds: null, objectIds: [], groupNames: [] },
  templates: [template]
});
assert.equal(snapshot.version, 6);
assert.equal(isCanonicalCalculationSnapshot(snapshot), true);
assert.deepEqual(snapshot.templates[0].questions[0].scoreOptions, [0, 2, 3, 5, 8]);
assert.equal(validateCalculationPolicySignature(snapshot, snapshot.calculationPolicySignature), true);
snapshot.templates[0].questions[0].scoreOptions = [0, 1, 2, 3, 5, 8];
assert.equal(validateCalculationPolicySignature(snapshot, snapshot.calculationPolicySignature), false);
const copiedTemplate = require('../src/core/models/scoringTemplateCopy').normalize({
  name: '复制离散评分', description: '', unknownRatioRules: [],
  questions: [{ question: '工作质量', scoreLabel: '', weight: 1, allowUnknown: false,
    minValue: 0, startValue: 0, maxValue: 8, stepValue: 1, scoreOptions: [0, 2, 3, 5, 8] }]
});
assert.deepEqual(copiedTemplate.questions[0].scoreOptions, [0, 2, 3, 5, 8]);
assert.equal(copiedTemplate.questions[0].maxValue, 8);

const root = path.resolve(__dirname, '..');
const migration = fs.readFileSync(path.join(root, 'db/deploy/20261215100000_scoring_discrete_score_options.sql'), 'utf8');
assert.match(migration, /score_options_json JSON NULL/);
assert.match(migration, /information_schema\.COLUMNS/);
assert.match(fs.readFileSync(path.join(root, 'src/utils/schemaContract.js'), 'utf8'),
  /\['score_questions', 'score_options_json'\]/);
const templates = fs.readFileSync(path.join(root, 'src/modules/scoring/routes/templates.js'), 'utf8');
const scoring = fs.readFileSync(path.join(root, 'src/modules/scoring/routes/scoring.js'), 'utf8');
const results = fs.readFileSync(path.join(root, 'src/modules/scoring/routes/results.js'), 'utf8');
assert.match(templates, /parseOptionList\(source\.scoreOptions\)/);
assert.match(templates, /sameText\.length === 1/);
assert.match(scoring, /scoreOptions\.invalidSubmission/);
assert.match(scoring, /SCORE_OPTIONS_CALCULATION_SNAPSHOT_VERSION/);
assert.match(results, /storedScoreOptions\(question\.scoreOptions\)/);
const validator = vm.runInNewContext(
  scoring.slice(scoring.indexOf('function isStepAligned'), scoring.indexOf('function addUnknownStats'))
    + '; validateSubmittedAnswers',
  {
    toNumber: (value, fallback = 0) => Number.isFinite(Number(value)) ? Number(value) : fallback,
    safeString: value => String(value == null ? '' : value).trim(),
    scoreOptionsTool: scoreOptions,
    scoringCopy: { scoreAnswersInvalid: 'invalid' },
    scoringExtension: require('../src/locales/zh-CN/scoringExtension'),
    localeCopy: { copy_57e36dc50b: 'missing {0}', copy_45604d4257: 'range {0}', copy_cc1ba72c8d: 'step {0}' },
    localeFormat: (text, values) => text.replace('{0}', values[0])
  }
);
const discreteQuestions = [{
  templateId: 'template-discrete', templateName: '离散评分', questionIndex: 1, globalQuestionIndex: 1,
  minValue: 0, startValue: 0, maxValue: 8, stepValue: 1, scoreOptions: [0, 2, 3, 5, 8],
  allowUnknown: true, templateUnknownRatioRules: []
}];
assert.equal(validator([{ questionIndex: 1, score: 3 }], discreteQuestions).ok, true);
const outside = validator([{ questionIndex: 1, score: 4 }], discreteQuestions);
assert.equal(outside.ok, false);
assert.equal(outside.message, '本题所选分数不在可选分数中，本次评分尚未提交。请重新选择后再提交。');
const noZeroQuestions = [{ ...discreteQuestions[0], scoreOptions: [2, 3, 5, 8] }];
assert.deepEqual(JSON.parse(JSON.stringify(validator([{ questionIndex: 1, score: 0, isUnknown: true }], noZeroQuestions).answers)),
  [{ questionIndex: 1, score: 0, isUnknown: true }]);
const miniScore = fs.readFileSync(path.join(root, '../miniprogram/subpackages/scoring/pages/score/score.wxml'), 'utf8');
const miniScoreScript = fs.readFileSync(path.join(root, '../miniprogram/subpackages/scoring/pages/score/score.js'), 'utf8');
assert.match(miniScore, /catchtap="onDiscreteScoreTap"/);
assert.match(miniScore, /!currentQuestion\.isDiscrete/);
assert.match(miniScoreScript, /scoreMatchesOptions\(score, scoreOptions\)/);
assert.match(miniScoreScript, /onDiscreteScoreTap/);
assert.match(miniScoreScript, /currentQuestion\.isDiscrete/);
const scoreCopy = require('../../miniprogram/subpackages/scoring/package-resources/locales/zh-CN/generated/subpackages/scoring/pages/score/score');
const miniQuestionApi = vm.runInNewContext(
  miniScoreScript.slice(miniScoreScript.indexOf('function isStepAligned'), miniScoreScript.indexOf('Page({'))
    + '; ({ normalizeQuestion, validateQuestion, computeSummaries })',
  {
    scoreOptionsTool: scoreOptions,
    scoringExtension: require('../src/locales/zh-CN/scoringExtension'),
    scoreFillSummary: require('../../shared/scoreFillSummary').scoreFillSummary,
    localeCopy: scoreCopy
  }
);
const miniQuestion = miniQuestionApi.normalizeQuestion({
  id: 'mini-discrete', question: '工作质量', minValue: 0, startValue: 0, maxValue: 8, stepValue: 1,
  scoreOptions: [0, 2, 3, 5, 8], allowUnknown: true
});
assert.equal(miniQuestion.isDiscrete, true);
const withheld = miniQuestionApi.normalizeQuestion({ ...miniQuestion, templateId: 'a', score: '0', isUnknown: true });
assert.equal(withheld.score, '');
const onlyUnknown = miniQuestionApi.computeSummaries([withheld]);
assert.equal(onlyUnknown.pageAllUnknown, true);
assert.equal(onlyUnknown.pageTotalMax, 0);
assert.equal(onlyUnknown.questionList[0].templateFooterAllUnknown, true);
const realZero = { ...miniQuestion, templateId: 'b', score: '0', questionWeight: 2 };
const partial = miniQuestionApi.computeSummaries([withheld, realZero]);
assert.equal(partial.pageAllUnknown, false);
assert.equal(partial.pageTotalMax, 16);
assert.equal(partial.pageTotalScore, 0);
assert.equal(partial.templateSummaries[0].allUnknown, true);
assert.equal(partial.templateSummaries[1].allUnknown, false);
const unanswered = miniQuestionApi.computeSummaries([withheld, { ...realZero, templateId: 'a', score: '', allowUnknown: false }]);
const ratio = (value, max) => scoreCopy.scoreRatio.replace('{value}', value).replace('{max}', max);
assert.ok(scoreCopy.incompleteScore);
assert.equal(unanswered.pageAllUnknown, false);
assert.equal(unanswered.questionList[1].templateFooterAllUnknown, false);
assert.equal(unanswered.questionList[1].templateFooterMax, 16);
assert.equal(unanswered.pageTotalText, ratio(scoreCopy.incompleteScore, 16));
assert.equal(unanswered.pageTotalScore, null);
assert.equal(unanswered.pageTotalNote, scoreCopy.unknownCountNote(1));
assert.equal(onlyUnknown.pageTotalText, require('../src/locales/zh-CN/scoringExtension').unknownRatio.fill.notScored);
assert.equal(onlyUnknown.pageTotalNote, scoreCopy.unknownCountNote(1));
assert.equal(partial.pageTotalNote, scoreCopy.unknownCountNote(1));
assert.equal(partial.questionList[1].templateFooterNote, '');
assert.equal(partial.templateSummaries[1].note, '');
const blank = { ...miniQuestion, templateId: 'a', score: '', allowUnknown: false };
const scored = { ...blank, score: '5', questionWeight: 1.5 };
const mixed = miniQuestionApi.computeSummaries([withheld, blank, scored, realZero]);
assert.equal(mixed.pageTotalText, ratio(scoreCopy.incompleteScore, 36));
assert.equal(mixed.pageTotalScore, null);
assert.equal(mixed.pageTotalNote, scoreCopy.unknownCountNote(1));
assert.equal(mixed.questionList[2].templateFooterText, ratio(scoreCopy.incompleteScore, 20));
assert.equal(mixed.questionList[2].templateFooterScore, null);
assert.equal(mixed.questionList[3].templateFooterText, ratio(0, 16));
assert.equal(mixed.questionList[2].templateFooterNote, scoreCopy.unknownCountNote(1));
assert.equal(mixed.templateSummaries[0].text, mixed.questionList[2].templateFooterText);
assert.equal(mixed.templateSummaries[0].note, mixed.questionList[2].templateFooterNote);
const noUnknown = miniQuestionApi.computeSummaries([blank, { ...blank, score: 0 }]);
assert.equal(noUnknown.pageTotalNote, '');
assert.equal(noUnknown.pageTotalMax, 16);
assert.equal(noUnknown.pageTotalScore, null);
assert.equal(noUnknown.pageTotalText, ratio(scoreCopy.incompleteScore, 16));
assert.equal(miniQuestionApi.computeSummaries([blank]).pageTotalText, ratio(scoreCopy.incompleteScore, 8));
assert.equal(miniQuestionApi.computeSummaries([blank], true).pageTotalText, scoreCopy.historicalScoreUnavailable);
assert.equal(miniQuestionApi.computeSummaries([blank, scored], true).pageTotalText, scoreCopy.historicalScoreUnavailable);
const invalid = miniQuestionApi.computeSummaries([{ ...blank, score: 4 }, scored]);
assert.equal(invalid.pageTotalText, ratio(scoreCopy.incompleteScore, 20));
const completed = miniQuestionApi.computeSummaries([withheld, { ...blank, score: '2' }, scored, realZero]);
assert.equal(completed.pageTotalText, ratio(9.5, 36));
assert.equal(completed.pageTotalNote, scoreCopy.unknownCountNote(1));
assert.equal(completed.pageTotalScore, 9.5);
assert.equal(completed.questionList[2].templateFooterText, ratio(9.5, 20));
assert.equal(miniQuestionApi.computeSummaries([{ ...blank, isUnknown: true }]).pageTotalText, ratio(scoreCopy.incompleteScore, 8));
assert.equal(miniQuestionApi.computeSummaries([withheld, {...withheld, score: 5}]).pageTotalNote, scoreCopy.unknownCountNote(2));
assert.deepEqual(miniQuestion.quickScores, ['0', '2', '3', '5', '8']);
assert.equal(miniQuestionApi.validateQuestion({ ...miniQuestion, score: '3' }).ok, true);
assert.equal(miniQuestionApi.validateQuestion({ ...miniQuestion, score: '4' }).errorText,
  '请选择本题提供的可选分数。');
const miniTemplate = fs.readFileSync(path.join(root, '../miniprogram/subpackages/scoring/pages/admin/adminWorkbenchContent.wxml'), 'utf8');
assert.match(miniTemplate, /scoringExtension\.scoreOptions\.template\.help/);
assert.match(miniTemplate, /scoringExtension\.scoreOptions\.template\.importHelp/);
const webFill = fs.readFileSync(path.join(root, '../web/src/views/scoring/ScoringFillView.vue'), 'utf8');
assert.match(webFill, /discrete-score-options/);
const keyboard = fs.readFileSync(path.join(root, '../web/src/components/ScoreKeyboard.vue'), 'utf8');
assert.match(webFill, /<ScoreKeyboard v-if="form && !form\.readOnly && !review && !loading && currentQuestion"/);
assert.match(webFill, /<button v-if="review"[^>]*@click="reviewAction"/);
assert.match(keyboard, /keyboard-navigation[\s\S]*<template v-if="!question\.isDiscrete">[\s\S]*keyboard-numpad/);
assert.match(miniScore, /class="kb-nav-row"[\s\S]*<block wx:if="{{!submissionReview && currentQuestion && !currentQuestion\.isDiscrete && !keyboardCollapsed}}">[\s\S]*class="kb-numpad"/);
assert.ok(miniScore.includes('class="score-option-section" wx:if="{{item.isDiscrete && !submissionReview}}"'));
assert.ok(miniScore.includes('class="unknown-option-row" wx:if="{{!readOnly && !submissionReview && item.allowUnknown}}"'));
assert.ok(miniScore.includes('wx:if="{{submissionReview}}" class="kb-nav-btn kb-nav-btn-submit kb-review-action'));
assert.ok(miniScore.includes('class="page-submit-bar" wx:if="{{!readOnly && !submissionReview &&'));
assert.equal(miniScore.split('{{submissionActionText}}').length, 2, '待核对或冲突时只显示一个操作入口');
const webTemplate = fs.readFileSync(path.join(root, '../web/src/runtime/templateQuestions.js'), 'utf8');
assert.match(webTemplate, /formatScoreInput/);
assert.match(webTemplate, /scoreOptions/);

console.log('评分可选分数：间隔/列表解析、模板导入、精确校验与 v6 快照测试通过');
