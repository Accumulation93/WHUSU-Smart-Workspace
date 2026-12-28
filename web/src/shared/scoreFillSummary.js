// 由 scripts/sync-shared-modules.js 从唯一源生成，请勿直接修改；修改唯一源后重新运行 node scripts/sync-shared-modules.js --write
'use strict';

// 填写页满分包含待评题，只排除允许且已选“不了解”的题。模板权重及最终换算由正式计分处理。
function emptySummary() {
  return { totalScore: 0, totalMax: 0, ratedCount: 0, questionCount: 0, unknownCount: 0, unknownEligibleCount: 0 };
}

function round(value) {
  return Math.round(value * 1000) / 1000;
}

function addAnswer(summary, question, answer) {
  summary.questionCount++;
  if (question.allowUnknown === true) summary.unknownEligibleCount++;
  if (question.allowUnknown === true && answer.unknown) {
    summary.unknownCount++;
    return;
  }
  const weight = Number(question.questionWeight || 1);
  summary.totalMax += Number(question.maxValue) * weight;
  const value = answer.score;
  if (answer.unknown || value == null || String(value).trim() === '' || !Number.isFinite(Number(value))) return;
  summary.totalScore += round(Number(value) * weight);
  summary.ratedCount++;
}

function describe(summary, copy, notScored, readOnly) {
  const { questionCount, ratedCount, unknownCount, unknownEligibleCount } = summary;
  summary.allUnknown = questionCount > 0 && unknownCount === questionCount;
  summary.unknownPercent = unknownEligibleCount ? round(unknownCount / unknownEligibleCount * 100) : 0;
  const complete = questionCount > 0 && ratedCount + unknownCount === questionCount;
  summary.totalScore = complete ? round(summary.totalScore) : null;
  summary.totalMax = round(summary.totalMax);
  summary.note = copy.unknownCountNote(unknownCount);
  if (summary.allUnknown) {
    summary.text = notScored;
  } else if (!complete && readOnly) {
    summary.text = copy.historicalScoreUnavailable;
  } else {
    const value = complete ? summary.totalScore : copy.incompleteScore;
    summary.text = copy.scoreRatio.replace('{value}', value).replace('{max}', summary.totalMax);
  }
}

function scoreFillSummary(questions, answerOf, copy, notScored, readOnly) {
  const groups = new Map();
  const total = emptySummary();
  questions.forEach((question, index) => {
    const id = question.templateId || question.templateName || 'default';
    if (!groups.has(id)) groups.set(id, {
      ...emptySummary(), templateId: id, templateName: question.templateName,
      templateSortOrder: question.templateSortOrder, unknownRatioRules: question.templateUnknownRatioRules || [],
      firstIndex: index
    });
    const group = groups.get(id);
    group.lastIndex = index;
    const answer = answerOf(question, index);
    addAnswer(group, question, answer);
    addAnswer(total, question, answer);
  });
  for (const group of groups.values()) describe(group, copy, notScored, readOnly);
  describe(total, copy, notScored, readOnly);
  return { groups, total };
}

const sharedModule = Object.freeze({ scoreFillSummary });

export { scoreFillSummary };
export default sharedModule;
