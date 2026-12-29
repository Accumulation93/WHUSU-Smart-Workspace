// 由 scripts/sync-shared-modules.js 从唯一源生成，请勿直接修改；修改唯一源后重新运行 node scripts/sync-shared-modules.js --write
'use strict';

import scoreArithmetic from './scoreArithmetic.js';
// 填写页满分包含待评题，只排除允许且已选“不了解”的题。模板权重及最终换算由正式计分处理。
function emptySummary() {
  return {
    totalScore: scoreArithmetic.createScoreSum(), totalMax: scoreArithmetic.createScoreSum(),
    ratedCount: 0, questionCount: 0, unknownCount: 0, unknownEligibleCount: 0
  };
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
  summary.totalMax.add(Number(question.maxValue), weight);
  const value = answer.score;
  if (answer.unknown || (typeof value !== 'number' && typeof value !== 'string') ||
      String(value).trim() === '' || !Number.isFinite(Number(value))) return;
  summary.totalScore.add(Number(value), weight);
  summary.ratedCount++;
}

function scoreRatioText(copy, score, max) {
  return copy.scoreRatio.replace('{value}', score).replace('{max}', max);
}

// 管理端读取已提交的模板得分，只根据该份答卷的题目快照还原已评分满分。
// 题目权重参与满分，模板权重仅展示。旧记录缺失或不一致时不推算分母。
function scoreRecordSummary(template, copy, notScored) {
  const questions = Array.isArray(template.questions) ? template.questions : [];
  const max = scoreArithmetic.createScoreSum();
  let unknownCount = 0;
  let hasMax = questions.length > 0;
  for (const question of questions) {
    if (question.isUnknown === true) {
      unknownCount++;
      continue;
    }
    const weight = question.weight == null ? 1 : Number(question.weight);
    if (question.maxValue == null || String(question.maxValue).trim() === '' ||
        !Number.isFinite(Number(question.maxValue)) || !Number.isFinite(weight) || weight <= 0) {
      hasMax = false;
      continue;
    }
    max.add(Number(question.maxValue), weight);
  }
  const consistent = template.unknownCount == null || Number(template.unknownCount) === unknownCount;
  const allUnknown = consistent && questions.length > 0 && unknownCount === questions.length;
  const score = template.score;
  let scoreText = copy.historicalScoreUnavailable;
  if (allUnknown) scoreText = notScored;
  else if (score != null && String(score).trim() !== '' && Number.isFinite(Number(score))) {
    scoreText = consistent && hasMax
      ? scoreRatioText(copy, score, max.value())
      : copy.scoreValue.replace('{value}', score);
  }
  return { allUnknown, scoreText, scoreNote: consistent ? copy.unknownCountNote(unknownCount) : '' };
}

function describe(summary, copy, notScored, readOnly) {
  const { questionCount, ratedCount, unknownCount, unknownEligibleCount } = summary;
  summary.allUnknown = questionCount > 0 && unknownCount === questionCount;
  summary.unknownPercent = unknownEligibleCount ? round(unknownCount / unknownEligibleCount * 100) : 0;
  const complete = questionCount > 0 && ratedCount + unknownCount === questionCount;
  summary.totalScore = complete ? summary.totalScore.value() : null;
  summary.totalMax = summary.totalMax.value();
  summary.note = copy.unknownCountNote(unknownCount);
  if (summary.allUnknown) {
    summary.text = notScored;
  } else if (!complete && readOnly) {
    summary.text = copy.historicalScoreUnavailable;
  } else {
    const value = complete ? summary.totalScore : copy.incompleteScore;
    summary.text = scoreRatioText(copy, value, summary.totalMax);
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

// 只解释服务端已经拒绝的提交，不在填写页重算跨答卷的额度。
function unknownLimitReview(result, questions, answers, formats) {
  if (!result || result.status !== 'unknown_ratio_exceeded' || typeof formats[result.scopeType] !== 'function') return null;
  const scope = result.scopeType;
  const activity = scope === 'scorer_activity_total';
  let ids = [];
  if (['record', 'scorer_category', 'all_scorers'].includes(scope)) {
    ids = [result.templateId];
  } else if (['clause_templates', 'clause_all', 'scorer_total'].includes(scope)) {
    // scorer_total 的 templateId 是策略编号，templateName 也不能代表整组模板。
    ids = Array.isArray(result.selectedTemplateIds) ? result.selectedTemplateIds : [];
  } else if (!activity) return null;

  const selected = new Set(ids.filter(id => typeof id === 'string' && id.trim()));
  const index = questions.findIndex((question, i) => question.allowUnknown === true
    && (activity || selected.has(question.templateId))
    && answers[i] && answers[i].questionIndex === i + 1 && answers[i].isUnknown === true);
  let templateNames = [];
  if (scope === 'clause_templates' && selected.size && selected.size === ids.length) {
    const names = new Map(questions.map(q => [q.templateId, String(q.templateName || '').trim()]));
    const all = Array.from(names.values());
    const matched = ids.map(id => names.get(id));
    if (matched.every(name => name && all.indexOf(name) === all.lastIndexOf(name))) templateNames = matched;
  }
  const message = formats[scope]({
    templateNames,
    templateName: String(result.templateName || ''),
    unknownCount: Number(result.unknownCount || 0),
    eligibleCount: Number(result.unknownEligibleCount || 0),
    actualPercent: Number(result.unknownPercent || 0),
    limitPercent: Number(result.unknownRatioLimit || 0)
  });
  return { index, message };
}

const sharedModule = Object.freeze({ scoreFillSummary, scoreRecordSummary, unknownLimitReview });

export { scoreFillSummary, scoreRecordSummary, unknownLimitReview };
export default sharedModule;
