'use strict';

// 旧版答案从 0 开始。每份答卷单独确定起点，保留原题号和重复行供校验。
function groupStoredAnswers(rows) {
  const grouped = new Map();
  for (const row of rows) {
    let group = grouped.get(row.record_id);
    if (!group) {
      group = [];
      grouped.set(row.record_id, group);
    }
    group.push({
      questionIndex: row.question_index == null ? NaN : Number(row.question_index),
      score: row.score,
      isUnknown: row.is_unknown === true || Number(row.is_unknown) === 1
    });
  }
  return grouped;
}

function questionOffset(rows) {
  return rows.some(item => item?.questionIndex != null && Number(item.questionIndex) === 0) ? 1 : 0;
}

// 仅用于提交前的历史额度统计。正式计分由 validateCalculationAnswers 逐题校验。
function indexQuotaAnswers(rows = []) {
  const offset = questionOffset(rows);
  const indexed = new Map();
  for (const answer of rows) indexed.set(answer.questionIndex + offset, answer);
  return indexed;
}

module.exports = { groupStoredAnswers, questionOffset, indexQuotaAnswers };
