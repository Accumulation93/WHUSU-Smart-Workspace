'use strict';

const assert = require('node:assert/strict');
const { EventEmitter } = require('node:events');
const fs = require('node:fs');
const path = require('node:path');
const { runAudit, currentAudit, identify } = require('../src/utils/operationContext');

if (!process.env.DEPLOY_TEST_DB_HOST) {
  console.log('未配置隔离数据库，未执行评分历史回读测试');
  process.exit(0);
}

// 复用独立临时库、人员岗位及真实 HTTP 表单。提交同时检查有、无请求上下文两种调用路径。
require('./helpers/scoreSubmissionLoad')(async ({ post, pool, org, activityId }) => {
  const audit = require('../src/modules/scoring/models/scoreAuditHistory');
  const impact = require('../src/modules/scoring/models/rescoreImpact');
  const objective = require('../src/modules/scoring/models/objectiveScores');
  const router = require('../src/modules/scoring/routes/scoring');
  const handler = router.stack.find(row => row.route?.path === '/submitScoreRecord').route.stack[0].handle;
  const requestWork = require('../src/utils/requestWork');
  const { orgStorage } = require('../src/utils/orgContext');
  const migration = fs.readFileSync(path.join(__dirname, '../db/deploy/20261230173500_scoring_audit_history.sql'), 'utf8');
  await pool.query(migration);
  await pool.query(migration);
  const history = async () => {
    const [rows] = await pool.query('SELECT * FROM scoring_audit_history WHERE org_id=?', [org]);
    for (const row of rows) {
      assert.equal(audit.verify(row), true, row.event_type);
      assert.doesNotMatch(JSON.stringify(row), /sample\d+|PRIVATE-|student_id|snapshot|templateName|questionIndex/);
    }
    return rows;
  };
  const asActor = (n, operation, work) => runAudit(operation, () => true, () => requestWork.run(() => orgStorage.run(org, () => {
    const authAccount = { id: 'a' + n, personId: 'p' + n };
    const authContext = { role: 'user', personId: 'p' + n, organizationId: org, contextId: 'c' + n,
      assignmentId: 'job' + n, membershipId: 'm' + n, legacyHrId: 'h' + n };
    identify(authAccount, authContext);
    return work({ authAccount, authContext, authSession: { id: 'sid' + n } });
  })));
  const send = (n, body) => asActor(n, '/api/submitScoreRecord', async auth => {
    let result;
    const res = Object.assign(new EventEmitter(), {
      json(data) { result = data; }, status() { return this; }
    });
    const traceId = currentAudit().traceId;
    await handler({ ...auth, body }, res);
    return { result, traceId, reason: currentAudit().reason };
  });
  const read = (n, targetId) => post(n, 'getScoreFormData', { targetId });
  const input = (form, score) => ({
    activityId, targetId: form.target.assignmentId, templateConfigSignature: form.rule.templateConfigSignature,
    existingRecordId: form.existingRecord?.id || '', existingRecordRevision: form.existingRecord?.revisionNumber || 0,
    actorAccountId: 'PRIVATE-forged', personId: 'PRIVATE-forged', traceId: 'PRIVATE-forged',
    answers: form.templateBundle.questions.map((_, i) => i === 0 ? { questionIndex: 1, unknown: true }
      : { questionIndex: i + 1, score: i === 1 ? 0 : score, question: 'PRIVATE-text' })
  });
  const original = input(await read(0, 'job1'), 8);
  const first = await post(0, 'submitScoreRecord', original);
  const [created] = await history();
  assert.equal(created.operation, 'internal');
  assert.equal(created.record_id, first.recordId);
  assert.equal(created.event_type, 'create');
  assert.equal(created.after_revision, 1);
  assert.equal(created.before_answers, null);
  assert.deepEqual(created.after_answers.slice(0, 3), [[1, 0, true], [2, 0, false], [3, 8, false]]);
  assert.equal(audit.verify({ ...created, after_answers: [[1, 1, false]] }), false);
  assert.equal(audit.verify({ ...created, target_id: 'other' }), false);

  const edit = input(await read(0, 'job1'), 7);
  const changed = await send(0, edit);
  assert.equal(changed.result.status, 'success');
  const updated = (await history()).find(row => row.trace_id === changed.traceId);
  assert.deepEqual([updated.actor_account_id, updated.actor_person_id, updated.actor_context_id, updated.actor_assignment_id],
    ['a0', 'p0', 'c0', 'job0']);
  assert.deepEqual([updated.scorer_person_id, updated.target_person_id, updated.target_assignment_id], ['p0', 'p1', 'job1']);
  assert.deepEqual([updated.before_revision, updated.after_revision], [1, 2]);
  assert.deepEqual(updated.before_answers, created.after_answers);
  assert.equal(updated.after_answers[9][1], 7);

  const stale = await send(0, edit);
  assert.equal(stale.result.status, 'score_revision_conflict');
  const invalid = await send(0, { ...edit, answers: edit.answers.slice(0, 9) });
  assert.equal(invalid.result.status, 'invalid_score');
  assert.equal(invalid.reason, 'score_answer_count');
  assert.equal(invalid.result.reason_code, undefined);
  const rejected = (await history()).filter(row => row.event_type === 'reject');
  assert.deepEqual(rejected.map(row => row.reason_code).sort(), ['score_answer_count', 'score_revision_conflict']);
  assert(rejected.every(row => row.before_revision === 2 && row.after_revision === null && row.after_answers === null));

  // 最后一题写入失败时，既不能推进原评分版本，也不能遗留已写入的更新历史。
  const latest = input(await read(0, 'job1'), 6);
  await pool.query("CREATE TRIGGER fail_history BEFORE INSERT ON scoring_audit_history FOR EACH ROW SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='fixture'");
  try {
    // 首提先写主记录和答案，历史表写入失败要让整单回滚。
    const attempted = await send(0, input(await read(0, 'job2'), 5));
    assert.equal(attempted.result.status, 'error');
    assert.equal((await history()).length, 4);
    assert(!(await read(0, 'job2')).existingRecord);
  } finally {
    await pool.query('DROP TRIGGER fail_history');
  }
  await pool.query("CREATE TRIGGER fail_score BEFORE INSERT ON score_answers FOR EACH ROW BEGIN IF NEW.question_index=10 THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='fixture'; END IF; END");
  try {
    const failed = await send(0, latest);
    assert.equal(failed.result.status, 'error');
    assert.equal((await history()).length, 4);
    const restored = await read(0, 'job1');
    assert.equal(restored.existingRecord.revisionNumber, 2);
    assert.equal(Number(restored.templateBundle.questions[9].score), 7);
  } finally {
    await pool.query('DROP TRIGGER fail_score');
  }
  const race = await Promise.all([send(0, latest), send(0, latest)]);
  assert.deepEqual(race.map(item => item.result.status).sort(), ['score_revision_conflict', 'success']);
  assert.equal((await history()).filter(row => row.after_revision === 3).length, 1);

  // 并发数高于提交队列上限。每一项的请求、实际操作者和评分人必须逐一对应。
  const judges = Array.from({ length: 9 }, (_, i) => i + 2);
  const submissions = await Promise.all(judges.map(async n => input(await read(n, 'job1'), n)));
  const many = await Promise.all(judges.map((n, i) => send(n, submissions[i])));
  const events = await history();
  many.forEach(({ result, traceId }, i) => {
    assert.equal(result.status, 'success');
    const event = events.find(row => row.trace_id === traceId);
    assert.equal(event.record_id, result.recordId);
    assert.equal(event.actor_person_id, 'p' + judges[i]);
    assert.equal(event.scorer_person_id, event.actor_person_id);
  });
  const ids = many.map(row => row.result.recordId);
  await assert.rejects(pool.withTransaction(db => impact.deleteRecords(db, 'other', ids)),
    { code: 'rescore_record_count_changed' });
  await asActor(0, '/api/batchSaveRateRules', () => pool.withTransaction(db => impact.deleteRecords(db, org, ids)));
  const removed = (await history()).filter(row => row.event_type === 'invalidate');
  assert.equal(removed.length, ids.length);
  assert.equal(new Set(removed.map(row => row.trace_id)).size, 1);
  assert(removed.every(row => row.before_answers.length === 10 && row.after_answers === null));

  const reference = { accountId: 'a0', personId: 'p0', sessionId: 'sid0', contextId: 'c0', organizationId: org };
  await pool.query("UPDATE authorization_organizations SET mode='enforced' WHERE org_id=?", [org]);
  const grant = { id: 'manage', enabled: true, effect: 'allow', organizationId: org,
    subjects: [{ kind: 'assignments', ids: ['job0'] }], scopes: [{ kind: 'organization' }], fields: null,
    capabilities: ['scoring.rules.create', 'scoring.rules.update', 'scoring.rules.delete'] };
  await pool.query("INSERT INTO authorization_rules(id,org_id,name,policy_json) VALUES ('manage',?,'manage',?)",
    [org, JSON.stringify(grant)]);
  const task = { activityId, name: 'PRIVATE-task', importerKind: 'assignment', importerId: 'job0', scope: 'all' };
  const { itemId } = await objective.save(reference, task);
  const load = (revision, rows, confirm = true) => asActor(0, '/api/importObjectiveScores', () =>
    objective.importScores(reference, { itemId, activityId, revision, rows, confirm }));
  const initial = [{ targetId: 'job1', score: 7.125 }, { targetId: 'job2', score: 0 }];
  const itemEvents = async () => (await history()).filter(row => row.item_id === itemId);
  await load(1, initial, false);
  assert.equal((await itemEvents()).length, 0);
  await load(1, initial);
  await assert.rejects(load(2, [initial[0], { targetId: 'job2', score: -1 }]), { objectiveReason: 'invalidRow' });
  assert.equal((await itemEvents()).filter(row => row.event_type === 'create').length, 2);
  await load(2, [{ targetId: 'job1', score: 9 }]);
  const overwritten = (await itemEvents()).filter(row => row.event_type === 'update');
  assert.equal(overwritten.length, 1);
  assert.equal(Number(overwritten[0].before_score), 7.125);
  assert.equal(Number(overwritten[0].after_score), 9);
  assert.equal(overwritten[0].before_importer_id, 'a0');
  const kept = await objective.save(reference, { ...task, itemId, revision: 3, scope: 'selected',
    targetIds: ['job1'], confirmRemoval: true });
  assert.equal(kept.removedCount, 1);
  const cleared = (await itemEvents()).find(row => row.event_type === 'clear');
  assert.equal(cleared.target_id, 'job2');
  assert.equal(Number(cleared.before_score), 0);
  assert.equal(cleared.after_score, null);
  await objective.remove(reference, { activityId, itemId, revision: 4 });
  assert.equal((await itemEvents()).filter(row => row.event_type === 'remove').length, 1);

  // 关联模板的客观录入按题保存。模板作废前核对受影响条目数，确认过期时不留虚假历史。
  await pool.query(`INSERT INTO score_objective_items
    (org_id,activity_id,id,name,weight,importer_kind,importer_id,scope_type,target_ids,entry_config)
    VALUES (?,?,'linked','PRIVATE-linked',1,'assignment','job0','all',JSON_ARRAY(),JSON_OBJECT('templateId','template'))`,
    [org, activityId]);
  const linked = (revision, value) => asActor(0, '/api/importObjectiveScores', () => objective.importScores(reference,
    { activityId, itemId: 'linked', revision, confirm: true,
      rows: [{ targetId: 'job1', answers: Array(10).fill(value) }] }));
  await linked(1, 4);
  await linked(2, 8);
  const linkedEvents = async () => (await history()).filter(row => row.item_id === 'linked');
  const revised = (await linkedEvents()).find(row => row.event_type === 'update');
  assert.deepEqual(revised.before_answers[0], [1, 4, false]);
  assert.deepEqual(revised.after_answers[9], [10, 8, false]);
  await assert.rejects(pool.withTransaction(db => impact.resetEntries(db, org, 'template', 2)),
    { code: 'rescore_record_count_changed' });
  assert.equal((await linkedEvents()).length, 2);
  await pool.withTransaction(db => impact.resetEntries(db, org, 'template', 1));
  const invalidated = (await linkedEvents()).find(row => row.event_type === 'invalidate');
  assert.deepEqual(invalidated.before_answers, revised.after_answers);
  assert.equal(invalidated.after_answers, null);
  assert.equal(Number(invalidated.before_score), Number(revised.after_score));
  console.log('评分历史回读通过，覆盖无请求号、零分与不了解、竞争修改、回滚、排队关联、组织隔离及客观部分覆盖清除');
}).catch(error => { console.error(error.stack); process.exitCode = 1; });
