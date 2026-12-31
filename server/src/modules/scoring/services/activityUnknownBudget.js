'use strict';

const questions = require('../models/scoreQuestion');
const targets = require('../models/scoringTargets');
const participants = require('./participants');
const { matchesTarget } = require('./scoreExpectations');
const { countPendingQuestions } = require('../utils/unknownRatioActivity');

// 一个评分人对一个对象只有一份问卷。条款重叠时提交会报规则冲突，不能借此增加额度。
async function loadActivityEligiblePlan({ orgId, expectedPairs, connection, pendingTargets }) {
  const byScorer = new Map();
  const ids = new Set();
  for (const pair of expectedPairs.values()) {
    const scorerId = pair.scorerAssignmentId || pair.scorerId;
    if (!byScorer.has(scorerId)) byScorer.set(scorerId, []);
    byScorer.get(scorerId).push(pair);
    for (const config of pair.templateConfigs) ids.add(config.templateId);
  }
  if (!byScorer.size) return new Map();
  const counts = await questions.countEligibleByTemplate(orgId, [...ids], connection);
  const budgets = new Map();
  function forScorer(pairs) {
    if (!pairs) return;
    const byTarget = new Map();
    for (const pair of pairs) {
      const configs = pair.templateConfigs;
      if (!budgets.has(configs)) {
        const byTemplate = new Map(configs.map(config => [config.templateId, counts.get(config.templateId)]));
        budgets.set(configs, configs.every(config => counts.has(config.templateId))
          ? { byTemplate, eligible: [...byTemplate.values()].reduce((sum, n) => sum + n, 0) }
          : null);
      }
      const budget = budgets.get(configs);
      const value = budget && { ruleId: pair.ruleId, ...budget };
      const targets = pendingTargets ? pendingTargets(pair) : [pair.targetId];
      for (const id of targets) byTarget.set(id, byTarget.has(id) ? null : value);
    }
    return byTarget;
  }
  // 管理端逐人使用后即可释放名单。单人提交仍返回原来的 Map。
  if (pendingTargets) return { get: scorerId => forScorer(byScorer.get(scorerId)) };
  const plan = new Map();
  for (const [id, pairs] of byScorer) plan.set(id, forScorer(pairs));
  return plan;
}

async function loadPendingTargets({ connection, orgId, activity, rule, scorerRecord, scorer,
  countedTargets, canSubmit }) {
  if (!rule) return;
  const clauses = rule.clauses.filter(clause => clause.templateConfigs.length);
  if (!clauses.length) return;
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
    expectedPairs.push({ scorerId, targetId, ruleId: rule.id, templateConfigs: matching[0].templateConfigs });
  }
  if (!expectedPairs.length) return;
  const plan = await loadActivityEligiblePlan({ orgId, expectedPairs, connection });
  return plan.get(scorerId);
}

// 单次提交内两项累计共用一次名单和模板查询。不跨事务或跨任职复用。
function createPendingCounter(loadOptions) {
  let pending;
  return async (countedTargets, ruleId, templateIds) => {
    if (!pending) pending = loadPendingTargets({ ...await loadOptions(), countedTargets });
    return countPendingQuestions(await pending, countedTargets, ruleId, templateIds);
  };
}

module.exports = { loadActivityEligiblePlan, createPendingCounter };
