'use strict';

const scoringExtension = require('../../../../../../locales/zh-CN/scoringExtension');

function toNumber(value) {
  const number = Number(value);
  return Number.isFinite(number) ? number : 0;
}

function round2(value) {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

function buildViewModel(summary) {
  const source = summary && typeof summary === 'object' ? summary : {};
  const rowsByTemplate = new Map();
  const templateLevelScopes = ['record', 'scorer_category', 'all_scorers'];
  for (const group of Array.isArray(source.templates) ? source.templates : []) {
    const templateId = String(group.templateId || '').trim();
    if (!templateId) continue;
    if (!rowsByTemplate.has(templateId)) {
      rowsByTemplate.set(templateId, {
        templateId,
        templateName: String(group.templateName || '').trim(),
        recordCount: 0,
        unknownCount: 0,
        unknownEligibleCount: 0,
        recordsAboveRecordLimit: 0,
        limits: new Map(),
        violated: false
      });
    }
    const row = rowsByTemplate.get(templateId);
    row.recordCount += toNumber(group.recordCount);
    row.unknownCount += toNumber(group.unknownCount);
    row.unknownEligibleCount += toNumber(group.unknownEligibleCount);
    row.recordsAboveRecordLimit += toNumber(group.recordsAboveRecordLimit);
    for (const scope of Array.isArray(group.scopes) ? group.scopes : []) {
      const scopeType = String(scope && scope.scopeType || '');
      if (!templateLevelScopes.includes(scopeType)) continue;
      const limit = toNumber(scope.maxPercent);
      if (limit > 0) row.limits.set(scopeType + ':' + limit, { scopeType, maxPercent: limit });
    }
    if (row.recordsAboveRecordLimit > 0) row.violated = true;
  }

  const policyList = Array.isArray(source.policies) ? source.policies : [];

  const rows = Array.from(rowsByTemplate.values())
    .filter(row => row.unknownEligibleCount > 0)
    .map(row => {
      const percent = row.unknownEligibleCount
        ? round2(row.unknownCount / row.unknownEligibleCount * 100)
        : 0;
      const limits = Array.from(row.limits.values()).sort((left, right) =>
        left.maxPercent - right.maxPercent || templateLevelScopes.indexOf(left.scopeType) - templateLevelScopes.indexOf(right.scopeType));
      const minimumLimit = limits.length ? limits[0].maxPercent : 0;
      const overLimit = row.violated || (minimumLimit > 0 && percent > minimumLimit);
      const nearLimit = !overLimit && minimumLimit > 0 && percent >= minimumLimit * 0.8;
      const progressPercent = minimumLimit > 0
        ? Math.max(0, Math.min(100, percent / minimumLimit * 100))
        : Math.max(0, Math.min(100, percent));
      return {
        templateId: row.templateId,
        templateName: row.templateName,
        recordCount: row.recordCount,
        unknownCount: row.unknownCount,
        unknownEligibleCount: row.unknownEligibleCount,
        unknownPercent: percent,
        progressPercent: round2(progressPercent),
        progressTone: overLimit ? 'danger' : (nearLimit ? 'warning' : 'normal'),
        limitText: limits.map(({ scopeType, maxPercent }) =>
          scoringExtension.unknownRatio.scopes[scopeType] + ' ≤ ' + maxPercent + '%').join(' / ')
      };
    })
    .sort((left, right) => left.templateName.localeCompare(right.templateName, 'zh-CN'));

  const totals = rows.reduce((result, row) => ({
    unknownCount: result.unknownCount + row.unknownCount,
    unknownEligibleCount: result.unknownEligibleCount + row.unknownEligibleCount
  }), { unknownCount: 0, unknownEligibleCount: 0 });
  const policyViolations = policyList
    .filter(item => item && ['scorer_total', 'scorer_activity_total'].includes(item.scopeType))
    .reduce((count, item) => count + Math.max(
      0,
      Number(item.violatingScorerCount || 0)
    ), 0);
  const policyRecordViolations = policyList
    .filter(item => item && !['scorer_total', 'scorer_activity_total'].includes(item.scopeType))
    .reduce((count, item) => count + Math.max(0, Number(item.recordsAboveLimit || 0)), 0);
  const recordViolations = rows.reduce(
    (count, row) => count + rowsByTemplate.get(row.templateId).recordsAboveRecordLimit,
    0
  );
  const activityPolicies = policyList
    .filter(item => item && item.scopeType === 'scorer_activity_total')
    .map(item => {
      const percent = toNumber(item.unknownPercent);
      const limit = toNumber(item.maxPercent);
      const violating = Number(item.violatingScorerCount || 0);
      return {
        policyId: String(item.policyId || 'scorer_activity_total'),
        label: scoringExtension.unknownRatio.scopes.all_scorers,
        unknownCount: toNumber(item.unknownCount),
        unknownEligibleCount: toNumber(item.unknownEligibleCount),
        unknownPercent: round2(percent),
        limitText: scoringExtension.unknownRatio.policy.summary.scorerActivityTotal({ maxPercent: limit }),
        scorerCount: Number(item.scorerCount || 0),
        violatingScorerCount: violating,
        progressPercent: round2(limit > 0
          ? Math.max(0, Math.min(100, percent / limit * 100))
          : Math.max(0, Math.min(100, percent))),
        progressTone: violating > 0 ? 'danger' : (limit > 0 && percent >= limit * 0.8 ? 'warning' : 'normal')
      };
    });

  return {
    rows,
    activityPolicies,
    totalUnknownCount: totals.unknownCount,
    totalEligibleCount: totals.unknownEligibleCount,
    totalPercent: totals.unknownEligibleCount
      ? round2(totals.unknownCount / totals.unknownEligibleCount * 100)
      : 0,
    violationCount: policyViolations + policyRecordViolations + recordViolations,
    hasWarning: policyViolations + policyRecordViolations + recordViolations > 0
  };
}

Component({
  properties: {
    summary: Object
  },
  data: {
    scoringExtension,
    viewModel: {
      rows: [],
      activityPolicies: [],
      totalUnknownCount: 0,
      totalEligibleCount: 0,
      totalPercent: 0,
      violationCount: 0,
      hasWarning: false
    }
  },
  observers: {
    summary(summary) {
      this.setData({ viewModel: buildViewModel(summary) });
    }
  }
});
