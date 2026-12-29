'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const scoreCopy = require('../../shared/locales/zh-CN/generated/subpackages/scoring/pages/score/score');
const notScored = require('../../shared/locales/zh-CN/scoringExtension').unknownRatio.fill.notScored;
const tableCopy = require('../../shared/locales/zh-CN/objectiveScoring');

function checkObjective({ parseAnswers, buildRows, parseRows }) {
  const question = { question: 'Q', weight: 0.15, minValue: -100, maxValue: 100, startValue: -100, stepValue: 0.01 };
  const expected = { answers: [99.75], score: 14.963, invalidIndex: -1 };
  assert.deepEqual(parseAnswers(['99.75'], [question]), expected);
  assert.deepEqual(parseAnswers(['99.75'], [{ ...question, weight: '0.1500' }]), expected);
  assert.equal(parseAnswers([99.75], [{ ...question, weight: undefined }]).invalidIndex, 0);
  assert.equal(parseAnswers([-99.75], [question]).score, -14.963);
  assert.equal(parseAnswers([0], [question]).score, 0);
  const small = { ...question, weight: 0.05 };
  assert.equal(parseAnswers([0.01, 0.01], [small, small]).score, 0.001);
  assert.equal(parseAnswers([0.01, -0.01], [small, small]).score, 0);
  assert.equal(parseAnswers([0.01], [{ ...question, weight: 0.0499 }]).score, 0);
  for (const invalid of ['', null, false, [], NaN, Infinity, 100.01, 2.001]) {
    assert.deepEqual(parseAnswers([0, invalid], [question, question]),
      { answers: [], score: null, invalidIndex: 1 });
  }
  assert.equal(parseAnswers([2], [{ ...question, scoreOptions: [0, 3] }]).invalidIndex, 0);
  assert.equal(parseAnswers([0.01], [{ ...question, stepValue: 0.02 }]).invalidIndex, 0);
  const targets = [{ id: 'one', name: 'One', matchCode: 'R1234567890ABCDEF' }];
  const sheet = buildRows(targets, tableCopy, [question]);
  sheet[1][sheet[0].length - 1] = '99.75';
  const parsed = parseRows(sheet, tableCopy, [question], targets);
  assert.equal(parsed.error, '');
  assert.deepEqual(parsed.rows[0].answers, expected.answers);
  assert.equal(parsed.rows[0].score, expected.score);
}

function checkSummary({ scoreFillSummary }) {
  const summary = (items, readOnly = false) => scoreFillSummary(items, q => q, scoreCopy, notScored, readOnly);
  const small = { templateId: 'a', questionWeight: 0.05, score: '0.01', maxValue: 0.01 };
  const full = summary([small, small]);
  for (const part of [full.total, full.groups.get('a')]) {
    assert.equal(part.totalScore, 0.001);
    assert.equal(part.totalMax, 0.001);
  }
  const large = { templateId: 'b', questionWeight: 0.15, score: 99.75, maxValue: 99.75 };
  const excluded = { ...large, score: 100, allowUnknown: true, unknown: true };
  const mixed = summary([small, small, large, excluded]);
  assert.equal(mixed.groups.get('b').totalScore, 14.963);
  assert.equal(mixed.total.totalScore, 14.964);
  assert.equal(mixed.total.totalMax, 14.964);
  assert.equal(mixed.total.unknownCount, 1);
  assert.equal(mixed.total.ratedCount, 3);
  assert.equal(mixed.total.note, scoreCopy.unknownCountNote(1));
  assert.equal(summary([excluded]).total.text, notScored);
  assert.equal(summary([{ ...large, score: -99.75 }]).total.totalScore, -14.963);
  assert.equal(summary([{ ...large, score: 0 }]).total.totalScore, 0);
  for (const score of ['', ' ', null, undefined, NaN, Infinity, false, [1]]) {
    const incomplete = summary([small, small, { ...large, score }]);
    assert.equal(incomplete.total.totalScore, null);
    assert.equal(incomplete.total.totalMax, 14.964);
    assert.equal(incomplete.total.ratedCount, 2);
  }
  assert.equal(summary([{ ...large, score: null }], true).total.text, scoreCopy.historicalScoreUnavailable);
}

test('客观单人录入和表格导入按整份题目加权求和后舍入，三端一致', async () => {
  checkObjective(require('../../shared/objectiveScoreTable'));
  checkObjective(require('../src/modules/scoring/utils/objectiveScoreTable'));
  checkObjective(require('../../miniprogram/subpackages/workspace/package-resources/utils/objectiveScoreTable'));
  checkObjective(await import('../../web/src/shared/objectiveScoreTable.js'));
});

test('填写页的模板小计和整页汇总保持同样精度，未评分、不了解和零分分开处理', async () => {
  checkSummary(require('../../shared/scoreFillSummary'));
  checkSummary(require('../../miniprogram/subpackages/scoring/package-resources/utils/scoreFillSummary'));
  checkSummary(await import('../../web/src/shared/scoreFillSummary.js'));
});
