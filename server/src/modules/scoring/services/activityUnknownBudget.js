'use strict';

const questions = require('../models/scoreQuestion');
const targets = require('../models/scoringTargets');
const participants = require('./participants');
const { matchesTarget } = require('./scoreExpectations');

// 一个评分人对一个对象只有一份问卷。条款重叠时提交会报规则冲突，不能借此增加额度。
async function loadActivityEligiblePlan({ orgId, expectedPairs, connection }) {
  const pairs = Array.from(expectedPairs.values());
  const ids = new Set();
  for (const pair of pairs) {
    for (const config of pair.templateConfigs) ids.add(config.templateId);
  }
  const counts = await questions.countEligibleByTemplate(orgId, [...ids], connection);
  const plan = new Map();
  for (const pair of pairs) {
    const scorerId = pair.scorerAssignmentId || pair.scorerId;
    if (!plan.has(scorerId)) plan.set(scorerId, new Map());
    const byTarget = plan.get(scorerId);
    if (byTarget.has(pair.targetId) || pair.templateConfigs.some(config => !counts.has(config.templateId))) {
      byTarget.set(pair.targetId, 0);
      continue;
    }
    const eligible = pair.templateConfigs.reduce((n, config) => n + counts.get(config.templateId), 0);
    byTarget.set(pair.targetId, eligible);
  }
  return plan;
}

async function countPendingEligible({ connection, orgId, activity, rule, scorerRecord, scorer,
  countedTargets, canSubmit }) {
  if (!rule) return 0;
  const clauses = rule.clauses.filter(clause => clause.templateConfigs.length);
  if (!clauses.length) return 0;
  // 单一范围先在数据库缩小名单；多范围只取一次人员匹配字段，不逐份查询。
  const candidates = targets.isObject(activity)
    ? await targets.listTargets(orgId, activity, connection)
    : await participants.listSubmissionCandidates(orgId, clauses.length === 1 ? clauses[0] : {}, scorer, connection);
  const scorerId = scorerRecord.assignment_id || scorerRecord.id;
  const expectedPairs = [];
  for (const target of candidates) {
    const targetId = target.assignment_id || target.id;
    if (target.isAvailable === false || countedTargets.has(targetId)) continue;
    if (!Number(rule.allow_self_assessment) && participants.isSameNaturalPerson(scorerRecord, target)) continue;
    const matching = clauses.filter(clause => matchesTarget(clause, scorer, target));
    if (matching.length !== 1 || !canSubmit(target)) continue;
    expectedPairs.push({ scorerId, targetId, templateConfigs: matching[0].templateConfigs });
  }
  if (!expectedPairs.length) return 0;
  const plan = await loadActivityEligiblePlan({ orgId, expectedPairs, connection });
  let total = 0;
  for (const eligible of plan.get(scorerId).values()) total += eligible;
  return total;
}

module.exports = { loadActivityEligiblePlan, countPendingEligible };
