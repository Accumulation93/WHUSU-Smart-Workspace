'use strict';

const pubCache = require('../utils/pubCache');
const pool = require('../../../config/db');
const cacheVersions = require('../../../core/models/cacheVersions');
const materializations = require('../models/publicationMaterialization');
const { resolveHistoricalParticipant } = require('./participants');
const { computeValidScoreMap } = require('../utils/scoreCalc');
const scoreExpectations = require('./scoreExpectations');

const pending = new Map();
const { createHash } = require('node:crypto');
const projectionModel = require('../models/scoreProjection');
const projection = require('./scoreProjection');
const { sameRevision } = require('./scoreProjectionState');
const { logger } = require('../../../utils/logger');

function scoreDigest({ scores, historicalTargets, diagnostics }) {
  // MySQL JSON 读回后字段顺序可能不同，按键名排序再核对完整公示内容。
  return createHash('sha256').update(JSON.stringify([scores, historicalTargets, diagnostics], (_, value) => {
    if (!value || typeof value !== 'object' || Array.isArray(value)) return value;
    return Object.fromEntries(Object.keys(value).sort().map(key => [key, value[key]]));
  })).digest('hex');
}

// 旧版计分会把从 0 开始的整份答卷归为题数不符。只重查可能受影响的摘要。
function needsAnswerReview(summary) {
  return summary?.diagnostics?.reasons?.answer_count_mismatch > 0 && summary.answerIndexVersion !== 2;
}

// 查公示与管理员查成绩共用原始计分规则，不复用查询者的授权结果。
async function currentSummary(activityId, orgId, ready, deferWrite = false) {
  const version = await projectionModel.publicStatus(orgId, activityId);
  if (ready && !needsAnswerReview(ready) && version.checksum && ready.inputChecksum === version.checksum && sameRevision(version, ready.inputRevision)
    && Array.isArray(ready.scores) && Array.isArray(ready.historicalTargets)
    && ready.diagnostics && ready.scores.every(pair => Array.isArray(pair) && pair[1])
    && scoreDigest(ready) === ready.scoreDigest) {
    return { diagnostics: ready.diagnostics, historicalTargets: ready.historicalTargets, finalScoreMap: new Map(ready.scores) };
  }
  const key = JSON.stringify([orgId, activityId, version.org, version.global, deferWrite]);
  if (pending.has(key)) return pending.get(key);
  const build = (async () => {
    const revision = await materializations.getRevision(pool, orgId);
    const targets = new Map();
    const output = await projection.run(activityId, orgId, {
      deferWrite,
      onRecord(record) { rememberTarget(targets, record); }
    }, computeValidScoreMap);
    const payload = presentation(output.result, targets);
    payload.inputRevision = output.revision;
    payload.inputChecksum = output.checksum;
    payload.scoreDigest = scoreDigest(payload);
    // 旧公示表仍供兼容读取，只有已核验的目录与公示摘要才能绑定。后台负责补齐。
    if (output.checksum && !deferWrite) {
      try { await materializations.save(activityId, orgId, revision, payload); }
      catch (error) { logger.warn('Publication refresh deferred', { code: error.code || error.name }); }
    }
    return { diagnostics: payload.diagnostics, historicalTargets: payload.historicalTargets, finalScoreMap: new Map(payload.scores) };
  })();
  if (pending.size < 8) pending.set(key, build);
  try { return await build; }
  finally { if (pending.get(key) === build) pending.delete(key); }
}

async function readPrepared(activityId, orgId, verify = false) {
  const versioned = await cacheVersions.ensureReady().then(() => true, () => false);
  const ready = versioned ? await materializations.get(activityId, orgId) : null;
  if (versioned && verify) {
    try { return await currentSummary(activityId, orgId, ready, true); }
    catch (error) {
      logger.warn('Publication projection bypassed', { code: error.code || error.name });
      const fresh = await pool.withTransaction(conn => calculate(conn, activityId, orgId));
      return { diagnostics: fresh.diagnostics, historicalTargets: fresh.historicalTargets, finalScoreMap: new Map(fresh.scores) };
    }
  }
  return ready && !needsAnswerReview(ready) ? { diagnostics: ready.diagnostics, historicalTargets: ready.historicalTargets, finalScoreMap: new Map(ready.scores) } : null;
}

async function calculateOnDemand(activityId, orgId) {
  const handle = await pubCache.open(activityId, orgId);
  const saved = await pubCache.get(activityId, orgId, handle);
  if (saved && !needsAnswerReview(saved) && saved.finalScoreMap instanceof Map && Array.isArray(saved.historicalTargets)) return saved;
  if (pending.has(handle.key)) return pending.get(handle.key);
  const build = (async () => {
    const { scores, diagnostics, historicalTargets, answerIndexVersion } = await pool.withTransaction(connection => calculate(connection, activityId, orgId));
    const data = {
      finalScoreMap: new Map(scores), diagnostics, historicalTargets
    };
    await pubCache.set(activityId, orgId, { ...data, answerIndexVersion }, handle);
    return data;
  })();
  if (pending.size < 8) pending.set(handle.key, build);
  try { return await build; }
  finally {
    if (pending.get(handle.key) === build) pending.delete(handle.key);
  }
}

function rememberTarget(targets, record) {
  const person = resolveHistoricalParticipant(record, 'target', []);
  const targetId = person.targetKind === 'object' ? person.objectId : person.assignmentId;
  if (!targetId || person.historicalAssignmentUnavailable) return;
  const { contextSnapshot, studentId, ...facts } = person;
  targets.set(targetId, facts);
}

async function calculate(connection, activityId, orgId) {
  const targets = new Map();
  const expectation = await scoreExpectations.loadExpectedTemplateWeights(activityId, orgId, null, connection);
  const computed = await computeValidScoreMap(activityId, orgId, {
    connection,
    currentTemplateWeights: expectation.weights,
    expectedTemplateWeightsByTarget: expectation.expectedByTarget,
    onRecord(record) { rememberTarget(targets, record); }
  });
  return presentation(computed, targets);
}

function presentation(computed, targets) {
  return {
    scores: Array.from(computed.finalScoreMap, ([id, row]) => [id, {
      finalScore: row.finalScore,
      hasFinalScore: row.hasFinalScore !== false && typeof row.finalScore === 'number'
    }]),
    diagnostics: { ...computed.diagnostics, records: [] },
    answerIndexVersion: 2,
    historicalTargets: [...targets.values()]
  };
}

async function prepare(activityId, orgId) {
  const { revision, payload } = await pool.withTransaction(async connection => {
    const revision = await materializations.getRevision(connection, orgId);
    const payload = await calculate(connection, activityId, orgId);
    return { revision, payload };
  });
  return materializations.save(activityId, orgId, revision, payload);
}

async function warmNextPublishedActivity() {
  await cacheVersions.ensureReady();
  const [next] = await materializations.listMissing(1, true);
  if (next) await currentSummary(next.activity_id, next.org_id, null);
}

async function preparePublishedActivities() {
  await cacheVersions.ensureReady();
  const missing = await materializations.listMissing(10000);
  for (const { activity_id, org_id } of missing) {
    if (!await prepare(activity_id, org_id)) throw Object.assign(new Error(), { code: 'scoring_materialization_revision_changed' });
  }
  if ((await materializations.listMissing(1)).length) throw Object.assign(new Error(), { code: 'scoring_materialization_incomplete' });
  return missing.length;
}

module.exports = { readPrepared, calculateOnDemand, calculate, currentSummary, warmNextPublishedActivity, preparePublishedActivities };
