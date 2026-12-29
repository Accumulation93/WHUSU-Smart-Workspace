'use strict';

const pool = require('../../../config/db');
const versions = require('../../../core/models/cacheVersions');
const { logger } = require('../../../utils/logger');
const model = require('../models/scoreProjection');
const state = require('./scoreProjectionState');
const expectations = require('./scoreExpectations');
const child = require('./scoreProjectionChild');

function report(error) {
  logger.warn('Scoring projection unavailable', { code: error.code || error.name });
}

// 评分事务只更新输入标识。查询和定时任务均在独立的一致性读取中取答卷、答案、应评计划。
// 写入失败不改变已算出的响应，版本差保留到下一轮，原始评分不依赖后台进程。
async function run(activityId, orgId, options, calculate) {
  if (!options.currentTemplateWeights) await require('./submissionQueue').waitForSubmissions(orgId, activityId);
  const { result, projection } = await pool.withTransaction(async connection => {
    const projection = await state.open(connection, orgId, activityId, options.verify);
    const args = { ...options, connection, projection };
    if (!args.currentTemplateWeights) {
      const plan = await expectations.loadExpectedTemplateWeights(activityId, orgId, null, connection);
      args.currentTemplateWeights = plan.weights;
      args.expectedTemplateWeightsByTarget = plan.expectedByTarget;
    }
    const result = await calculate(activityId, orgId, args);
    return { result, projection };
  });
  let saved = false;
  // 管理端在进入事务前已读取应评计划。中途发生变化时由响应前复核重试，不能写入混合版本。
  if (options.deferWrite && projection.dirty) {
    // 查询直接返回本次计算结果。版本差由后台拾取，同版本损坏另行通知，不排队写大块。
    if (projection.repair) model.requestRepair(orgId, activityId, projection.stored.baseChecksum).catch(report);
    projection.checksum = '';
  } else if (projection.dirty && (!options.inputRevision || state.sameRevision(options.inputRevision, projection.revision))) {
    try { saved = await projection.persist(result); }
    catch (error) { report(error); }
  }
  return { result, revision: projection.revision, checksum: projection.checksum, saved, verified: projection.verified,
    writtenTargets: saved ? projection.writtenTargets : 0, readCount: projection.readCount, reused: projection.reused.size,
    recalculated: result.finalScoreMap.size - projection.reused.size };
}

async function read(activityId, orgId, options, calculate) {
  try {
    await versions.ensureReady();
    return (await run(activityId, orgId, { ...options, deferWrite: true }, calculate)).result;
  } catch (error) {
    // 旧库、升级窗口、损坏的派生数据均回到同一原始算法。绝不把读取失败视为空答卷。
    if (error.code !== 'CACHE_VERSION_CONTRACT_INCOMPLETE') report(error);
    return calculate(activityId, orgId, options);
  }
}

let active;
let publicationDue = false;
const retryAfter = new Map();
async function step() {
  await versions.ensureReady();
  const rows = await model.next();
  const row = rows.find(r => (retryAfter.get(JSON.stringify([r.org_id, r.id])) || 0) <= Date.now());
  if (!row) return;
  const key = JSON.stringify([row.org_id, row.id]);
  try {
    const output = await child.launch(row);
    retryAfter.delete(key);
    return output;
  } catch (error) {
    if (retryAfter.size > 64) retryAfter.clear();
    retryAfter.set(key, Date.now() + 15000);
    throw error;
  }
}

async function drain() {
  const output = await step().catch(report);
  if (publicationDue) {
    publicationDue = false;
    const missing = await require('../models/publicationMaterialization').listMissing(1, true);
    if (missing.length) await child.launch({ publication: true });
  }
  return output;
}

// 定期核对和公示补算共用一个执行名额，空闲轮询不创建子进程。
function tick(warmPublication = false) {
  if (warmPublication) publicationDue = true;
  if (!active) active = drain().catch(report).finally(() => { active = null; });
  return active;
}

module.exports = { run, read, tick };
