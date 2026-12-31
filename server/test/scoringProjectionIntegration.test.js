'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');
const crypto = require('node:crypto');
const zlib = require('node:zlib');

test('增量成绩与完整计算一致，串联全评、改分、撤回、损坏修复和并发提交', {
  skip: !process.env.DEPLOY_TEST_DB_HOST
}, async () => require('./helpers/scoreSubmissionLoad')(async ({ post, pool, org, activityId }) => {
  const service = require('../src/modules/scoring/services/scoreProjection');
  const model = require('../src/modules/scoring/models/scoreProjection');
  const { computeValidScoreMap } = require('../src/modules/scoring/utils/scoreCalc');
  const expectations = require('../src/modules/scoring/services/scoreExpectations');
  const run = (extra = {}) => service.run(activityId, org, { includeCounts: true, ...extra }, computeValidScoreMap);
  async function check(extra = {}) {
    const output = await run(extra);
    const plan = await expectations.loadExpectedTemplateWeights(activityId, org);
    const baseline = await computeValidScoreMap(activityId, org, { connection: pool, includeCounts: true,
      currentTemplateWeights: plan.weights, expectedTemplateWeightsByTarget: plan.expectedByTarget, ...extra });
    assert.deepEqual(output.result, baseline);
    return output;
  }
  await pool.query("UPDATE rate_rule_clauses SET scope_type='same_work_group_identity',require_all_complete=1 WHERE org_id=? AND id='cl0'", [org]);
  let seq = 0;
  async function submit(actor, targetId, value, unknown = false) {
    const form = await post(actor, 'getScoreFormData', { targetId });
    return post(actor, 'submitScoreRecord', { targetId, clientRequestId: 'proj' + (++seq),
      templateConfigSignature: form.rule.templateConfigSignature,
      existingRecordId: form.existingRecord?.id, existingRecordRevision: form.existingRecord?.revisionNumber,
      answers: form.templateBundle.questions.map((_, i) => unknown && i === 0
        ? { questionIndex: 1, unknown: true } : { questionIndex: i + 1, score: value }) });
  }
  const initial = await submit(0, 'job1', 8, true);
  // 同一必评组混用旧 0 起点和当前 1 起点。首题不了解的计分和统计必须一致。
  const [shifted] = await pool.query(
    'UPDATE score_answers SET question_index=question_index-1 WHERE org_id=? AND record_id=? ORDER BY question_index',
    [org, initial.recordId]);
  assert.equal(shifted.affectedRows, 10);
  const first = await check();
  assert.equal(first.recalculated, 0);
  assert.equal(first.result.diagnostics.skippedRecords, 1);
  assert.equal(first.saved, true);
  await submit(0, 'job2', 7);
  assert.equal((await check()).recalculated, 0);
  const last = await submit(0, 'job3', 6);
  const all = await check();
  assert.equal(all.readCount, 1);
  assert.equal(all.recalculated, 3);
  assert.deepEqual([...all.result.finalScoreMap.values()].map(r => r.finalScore).sort(), [60, 70, 72]);
  assert.equal(all.result.finalScoreMap.get('job1').unknownCount, 1);
  assert.equal((await check()).reused, 3);
  const old = (await model.read(pool, org, activityId)).saved;
  await submit(0, 'job2', 9);
  assert.equal((await run({ inputRevision: all.revision })).saved, false);
  const edit = await check();
  assert.equal(edit.readCount, 1);
  assert.equal(edit.reused, 2);
  assert.equal(edit.result.finalScoreMap.get('job2').finalScore, 90);
  assert.equal(edit.writtenTargets, 1);
  const parts = require('../src/modules/scoring/models/scoreProjectionParts');
  const latest = (await model.read(pool, org, activityId)).saved;
  assert.equal(await parts.saveParts(org, activityId, all.revision, old.checksum, old.payload, false,
    latest.checksum, [], []), false);
  assert.deepEqual((await model.read(pool, org, activityId)).saved, latest);
  assert.equal((await model.read(pool, 'elsewhere', activityId)).saved, undefined);
  const verified = await check({ verify: true });
  assert.equal(verified.writtenTargets, 0);
  const before = (await model.read(pool, org, activityId)).saved;
  await pool.query('UPDATE score_answers SET score=1 WHERE org_id=? AND record_id=? AND question_index=2', [org, last.recordId]);
  const preview = await service.run(activityId, org, { includeCounts: true, deferWrite: true }, computeValidScoreMap);
  assert.equal(preview.saved, false);
  assert.equal(preview.result.finalScoreMap.get('job3').finalScore, 55);
  assert.deepEqual((await model.read(pool, org, activityId)).saved, before);
  assert.equal((await check()).result.finalScoreMap.get('job3').finalScore, 55);
  await pool.query("UPDATE clause_template_configs SET weight=0.5 WHERE org_id=? AND clause_id='cl0'", [org]);
  assert.equal((await check()).result.finalScoreMap.get('job2').finalScore, 45);
  await pool.query('DELETE FROM score_records WHERE org_id=? AND id=?', [org, last.recordId]);
  const undone = await check();
  assert.equal(undone.result.finalScoreMap.size, 0);
  assert.equal(undone.result.submittedByTarget.size, 2);
  await submit(0, 'job3', 0);
  assert.equal((await check()).result.finalScoreMap.get('job3').finalScore, 0);
  const key = id => crypto.createHash('sha256').update('target:' + id).digest('hex');
  const corrupt = async (id, change) => {
    const { saved, blocks } = await model.read(pool, org, activityId);
    const block = blocks.find(item => item.partKey === key(id));
    const decoded = JSON.parse(zlib.inflateSync(block.payload));
    assert.doesNotMatch(JSON.stringify(decoded), /"student_?[Ii]d":/);
    change(decoded);
    const bytes = zlib.deflateSync(JSON.stringify(decoded));
    const sum = crypto.createHash('sha256').update(bytes).digest();
    const header = JSON.parse(saved.payload);
    header.entries.find(([partKey]) => partKey === block.partKey)[1] = sum.toString('hex');
    const payload = Buffer.from(JSON.stringify(header));
    assert.ok(await parts.saveParts(org, activityId, saved, crypto.createHash('sha256').update(payload).digest(),
      payload, false, saved.checksum, [{ ...block, checksum: sum, payload: bytes }], []));
  };
  await corrupt('job1', block => { block.result.groups = []; });
  await corrupt('job2', block => { delete block.result; });
  assert.equal((await check()).recalculated, 2);
  assert.equal((await check()).reused, 3);
  await corrupt('job1', block => { block.records[0][1].fact.templates[0].questionAnswers.pop(); });
  assert.equal((await check()).readCount, 1);
  await pool.query('DELETE FROM scoring_result_projection_parts WHERE org_id=? AND activity_id=? AND format_version=? AND part_key=?',
    [org, activityId, model.FORMAT, key('job2')]);
  assert.equal((await model.publicStatus(org, activityId)).checksum, null);
  const patched = await check({ deferWrite: true });
  assert.equal(patched.readCount, 1);
  assert.equal(patched.saved, false);
  assert.equal(patched.checksum, '');
  for (let i = 0; i < 30 && !(await model.next()).length; i++) {
    await new Promise(resolve => setTimeout(resolve, 10));
  }
  assert.equal(Number((await model.next())[0].verify), 1);
  assert.equal((await check()).readCount, 1);
  await pool.query("UPDATE scoring_result_projections SET payload='bad' WHERE org_id=? AND activity_id=? AND format_version=?",
    [org, activityId, model.FORMAT]);
  assert.equal((await check()).verified, true);
  const writers = Array.from({ length: 20 }, (_, i) => submit(19 + i, 'job' + (i === 19 ? 39 : 19 + (i + 1) % 19), i % 11));
  await Promise.all([...writers, run(), run()]);
  const after = await check();
  assert.equal(after.result.diagnostics.acceptedRecords, 23);
  assert.equal((await check()).readCount, 0);
  const verifiedAfterMixed = await check({ verify: true });
  assert.equal(verifiedAfterMixed.readCount, 23);
  assert.equal(verifiedAfterMixed.writtenTargets, 0);
  const publicResults = require('../src/modules/scoring/services/publicationSummary');
  const storedResults = require('../src/modules/scoring/models/publicationMaterialization');
  const published = async () => publicResults.currentSummary(activityId, org, await storedResults.get(activityId, org));
  await pool.query(`INSERT INTO score_objective_items
    (id,org_id,activity_id,name,weight,importer_kind,importer_id,scope_type,target_ids)
    VALUES ('item',?,?,'Objective',0.5,'assignment','job0','assigned','["job2"]')`, [org,activityId]);
  assert.equal((await check()).result.finalScoreMap.get('job2').finalScore, null);
  await pool.query(`INSERT INTO score_objective_values (org_id,activity_id,item_id,target_id,score,imported_by)
    VALUES (?,?,'item','job2',60,'job0')`, [org, activityId]);
  assert.equal((await published()).finalScoreMap.get('job2').finalScore, 75);
  const warm = await storedResults.get(activityId, org);
  await pool.query("INSERT INTO result_publications(id,activity_id,org_id,is_published,published_at) VALUES ('test-ready',?,?,1,UTC_TIMESTAMP())", [activityId, org]);
  assert.equal((await storedResults.listMissing(1, true)).length, 0);
  assert.equal((await model.publicStatus(org, activityId)).checksum, warm.inputChecksum);
  assert.ok(warm.historicalTargets.length);
  // 还原同版本但旧版遗漏过题号 0 的公示，保留自洽的旧摘要，验证不能仅凭版本或内容校验直接命中。
  const stale = structuredClone(warm);
  delete stale.answerIndexVersion;
  stale.scores = stale.scores.filter(([key]) => key !== 'job1');
  stale.diagnostics.reasons.answer_count_mismatch = 1;
  stale.scoreDigest = crypto.createHash('sha256').update(JSON.stringify(
    [stale.scores, stale.historicalTargets, stale.diagnostics], (_, value) =>
      !value || typeof value !== 'object' || Array.isArray(value) ? value
        : Object.fromEntries(Object.keys(value).sort().map(key => [key, value[key]]))
  )).digest('hex');
  const revision = await storedResults.getRevision(pool, org);
  assert.equal(await storedResults.save(activityId, org, revision, stale), true);
  assert.equal((await storedResults.listMissing(1, true)).length, 1);
  assert.equal((await storedResults.listMissing(1)).length, 0);
  assert.equal(await publicResults.readPrepared(activityId, org), null);
  const review = await publicResults.currentSummary(activityId, org, stale, true);
  assert.equal(review.finalScoreMap.get('job1').finalScore, new Map(warm.scores).get('job1').finalScore);
  assert.equal((await storedResults.get(activityId, org)).answerIndexVersion, undefined);
  await published();
  assert.equal((await storedResults.get(activityId, org)).answerIndexVersion, 2);
  assert.equal((await storedResults.listMissing(1, true)).length, 0);
  await pool.query("UPDATE scoring_publication_materializations SET payload=JSON_SET(payload,'$.historicalTargets',JSON_ARRAY()) WHERE org_id=? AND activity_id=?", [org, activityId]);
  assert.equal((await published()).historicalTargets.length, warm.historicalTargets.length);
  assert.equal((await storedResults.get(activityId, org)).historicalTargets.length, warm.historicalTargets.length);
  await pool.query("UPDATE score_objective_values SET score=0 WHERE org_id=? AND item_id='item'", [org]);
  assert.equal((await model.next()).some(row => row.id === activityId), true);
  const instant = await publicResults.currentSummary(activityId, org, warm, true);
  assert.equal(instant.finalScoreMap.get('job2').finalScore, 45);
  assert.equal((await model.next()).some(row => row.id === activityId), true);
  assert.equal((await check()).writtenTargets, 1);
  assert.equal((await storedResults.listMissing(1, true)).length, 1);
  assert.equal((await published()).finalScoreMap.get('job2').finalScore, 45);
  assert.equal((await storedResults.listMissing(1, true)).length, 0);
  assert.equal((await model.next()).length, 0);
  await pool.query('DELETE FROM scoring_result_projections WHERE org_id=? AND activity_id=?', [org, activityId]);
  assert.equal((await published()).finalScoreMap.get('job2').finalScore, 45);
  assert.equal((await check()).reused, 23);
  await pool.query('UPDATE scoring_result_projections SET verified_at=UTC_TIMESTAMP() - INTERVAL 1 HOUR WHERE org_id=?', [org]);
  const [due] = await model.next();
  assert.equal(Number(due.verify), 1);
  const child = require('../src/modules/scoring/services/scoreProjectionChild');
  const finished = await child.launch(due);
  assert.equal(finished.saved, true);
  assert.equal(finished.verified, true);
  assert.equal(finished.readCount, 23);
  assert.equal((await model.next()).length, 0);
  assert.equal((await check()).readCount, 0);
  assert.equal((await check({ verify: true })).verified, true);
  assert.equal((await model.next()).length, 0);

  // 只模拟调度来源。真实进程的读取、核算和回写已在上面用独立数据库覆盖。
  const versions = require('../src/core/models/cacheVersions');
  const original = [versions.ensureReady, model.next, storedResults.listMissing, child.launch];
  const jobs = [];
  try {
    versions.ensureReady = async () => {};
    model.next = async () => [due];
    storedResults.listMissing = async () => [due];
    child.launch = async job => {
      jobs.push(job.publication ? 'publication' : 'projection');
      await new Promise(resolve => setImmediate(resolve));
    };
    const firstWork = service.tick();
    assert.equal(service.tick(true), firstWork);
    assert.equal(service.tick(), firstWork);
    await firstWork;
    assert.deepEqual(jobs, ['projection', 'publication']);
    model.next = storedResults.listMissing = async () => [];
    await service.tick(true);
    assert.equal(jobs.length, 2);
  } finally {
    [versions.ensureReady, model.next, storedResults.listMissing, child.launch] = original;
  }
}));
