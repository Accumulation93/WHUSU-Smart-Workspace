'use strict';

function calculateCurrentStats(questions, answers) {
  const answerMap = new Map((answers || []).map(answer => [
    Number(answer.questionIndex),
    answer.isUnknown === true
  ]));
  let unknownCount = 0;
  let unknownEligibleCount = 0;
  for (let index = 0; index < (questions || []).length; index += 1) {
    const question = questions[index];
    if (question.allowUnknown !== true) continue;
    unknownEligibleCount += 1;
    if (answerMap.get(Number(question.globalQuestionIndex || question.questionIndex || index + 1))) {
      unknownCount += 1;
    }
  }
  return { unknownCount, unknownEligibleCount };
}

function evaluateActivityTotalLimits(stats) {
  const current = stats && stats.current || {};
  const previous = stats && stats.previous || {};
  const currentUnknown = Number(current.unknownCount || 0);
  const excludedUnknown = Number(previous.excludedUnknownCount || 0);
  if (!currentUnknown || currentUnknown <= excludedUnknown) return null;
  const totalUnknown = Number(previous.unknownCount || 0) + currentUnknown;
  const totalEligible = Number(previous.unknownEligibleCount || 0) + Number(current.unknownEligibleCount || 0)
    + Number(stats.pendingEligibleCount || 0);
  const percent = totalEligible ? totalUnknown / totalEligible * 100 : 0;
  for (const policy of Array.isArray(stats && stats.policies) ? stats.policies : []) {
    const limit = Number(policy.maxPercent);
    if (!totalEligible || percent <= limit + 1e-8) continue;
    return {
      policyId: String(policy.policyId || policy.id || ''),
      scopeType: 'scorer_activity_total',
      unknownCount: totalUnknown,
      unknownEligibleCount: totalEligible,
      unknownPercent: Math.round(percent * 1000) / 1000,
      unknownRatioLimit: limit
    };
  }
  return null;
}

module.exports = {
  calculateCurrentStats,
  evaluateActivityTotalLimits
};
