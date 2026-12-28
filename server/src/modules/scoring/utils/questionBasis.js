'use strict';

const { safeString } = require('../../../utils/helpers');
const scoreOptionsTool = require('./scoringScoreOptions');

function questionBasis(questions) {
  return (Array.isArray(questions) ? questions : []).map((source) => {
    const item = source || {};
    const scoreOptions = scoreOptionsTool.storedScoreOptions(
      item.scoreOptions !== undefined ? item.scoreOptions : item.score_options_json
    ).slice().sort((left, right) => left - right);
    return {
      question: safeString(item.question),
      weight: Number(item.weight == null ? 1 : item.weight),
      allowUnknown: item.allowUnknown === true || Number(item.allow_unknown) === 1,
      scoreLabel: safeString(item.scoreLabel !== undefined ? item.scoreLabel : item.score_label),
      minValue: Number(item.minValue !== undefined ? item.minValue : item.min_value),
      startValue: Number(item.startValue !== undefined ? item.startValue : item.start_value),
      maxValue: Number(item.maxValue !== undefined ? item.maxValue : item.max_value),
      stepValue: Number(item.stepValue !== undefined ? item.stepValue : item.step_value),
      scoreOptions
    };
  });
}

function questionBasisSignature(questions) {
  return JSON.stringify(questionBasis(questions));
}

// 展示说明不改变计分。完整题面仍用于表单版本、历史快照和导入预览。
function scoringBasisSignature(questions) {
  return JSON.stringify(questionBasis(questions).map(({ scoreLabel, ...scoring }) => scoring));
}

module.exports = { questionBasisSignature, scoringBasisSignature };
