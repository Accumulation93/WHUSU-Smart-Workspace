'use strict';

const { isRevisionDraft } = require('./auditStepView');

function orderOf(step) {
  return Number(step.sortOrder || step.sort_order);
}

function currentWorkflowSteps(rawSteps) {
  const rounds = new Map();
  let latest = 1;
  for (const step of Array.isArray(rawSteps) ? rawSteps : []) {
    if (!step || isRevisionDraft(step) || !orderOf(step)) continue;
    const round = Number(step.round) || 1;
    if (!rounds.has(round)) rounds.set(round, []);
    rounds.get(round).push(step);
    latest = Math.max(latest, round);
  }
  const byOrder = (a, b) => orderOf(a) - orderOf(b);
  const steps = (rounds.get(latest) || []).sort(byOrder);
  // 旧版允许从驳回步骤续审。只沿相邻驳回记录向前补齐通过的步骤，不带入旧轮次尾部。
  for (let round = latest - 1; round > 0 && steps.length; round--) {
    const first = orderOf(steps[0]);
    if (first === 1) break;
    const previous = rounds.get(round);
    if (!previous || !previous.some(step => orderOf(step) === first && step.status === 'rejected')) break;
    const prefix = previous.filter(step => orderOf(step) < first).sort(byOrder);
    if (prefix.some(step => step.status !== 'approved')) break;
    steps.unshift(...prefix);
  }
  return steps;
}

function calculateWorkflowProgress(rawSteps) {
  const effectiveSteps = currentWorkflowSteps(rawSteps).map(step => ({
    sortOrder: orderOf(step), round: Number(step.round) || 1, status: String(step.status || '')
  }));
  const approvedCount = effectiveSteps.filter(function(step) {
    return step.status === 'approved';
  }).length;
  const rejectedStep = effectiveSteps.find(function(step) {
    return step.status === 'rejected';
  }) || null;

  return {
    stepsPerRound: effectiveSteps.length || 1,
    approvedCount,
    rejectedStep,
    effectiveSteps
  };
}

module.exports = { calculateWorkflowProgress, currentWorkflowSteps };
