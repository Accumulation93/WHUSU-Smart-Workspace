'use strict';

const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const mysql = require('mysql2/promise');

test('个人评分明细和授权检查用同一组索引，兼容三类编号并去重', {
  skip: !process.env.DEPLOY_TEST_DB_HOST
}, async () => require('./helpers/scoreSubmissionLoad')(async ({ post, pool, org, activityId }) => {
  const { orgStorage } = require('../src/utils/orgContext');
  const records = require('../src/modules/scoring/models/scoreRecord');
  const targetId = 'job1';
  const form = await post(0, 'getScoreFormData', { targetId });
  const saved = await post(0, 'submitScoreRecord', {
    targetId, templateConfigSignature: form.rule.templateConfigSignature, clientRequestId: 'target-lookup',
    answers: form.templateBundle.questions.map((_, i) => ({ questionIndex: i + 1, score: 8 }))
  });
  const lookup = (id = targetId) => orgStorage.run(org, () => records.getByTarget(activityId, id));
  const answers = require('../src/modules/scoring/models/scoreAnswer');
  const detailFields = ['calculation_context_snapshot', 'id', 'submitted_at', 'template_config_signature'];
  const [targetRecord] = await lookup();
  assert.equal(targetRecord.id, saved.recordId);
  assert.deepEqual(Object.keys(targetRecord).sort(), detailFields);
  const record = await orgStorage.run(org, () => records.getById(saved.recordId));
  assert.deepEqual(record, { ...targetRecord, activity_id: activityId });
  const stored = await orgStorage.run(org, () => answers.getByRecordId(saved.recordId));
  assert.deepEqual(Object.keys(stored[0]).sort(), ['is_unknown', 'question_index', 'record_id', 'score']);
  assert.deepEqual(stored.map(row => [row.record_id, row.question_index, Number(row.score), row.is_unknown]),
    form.templateBundle.questions.map((_, i) => [saved.recordId, i + 1, 8, 0]));
  assert.equal(await orgStorage.run('other-org', () => records.getById(saved.recordId)), null);
  assert.deepEqual(await orgStorage.run('other-org', () => answers.getByRecordId(saved.recordId)), []);

  await pool.query("INSERT INTO score_activities(id, name, org_id) VALUES ('other', 'other', ?)", [org]);
  const insert = rows => pool.query(`INSERT INTO score_records
    (id,activity_id,org_id,rule_id,scorer_id,scorer_subject_key,target_id,target_person_id,
     target_assignment_id,target_subject_key,updated_at,calculation_context_snapshot)
    VALUES ?`, [rows]);
  const row = (id, legacy, person, assignment, organization = org, activity = activityId) =>
    [id, activity, organization, 'r0', id, 'assignment:' + id, legacy, person, assignment,
      'assignment:' + (assignment || legacy), '2026-12-01 00:00:00', '{"sample":1}'];
  await insert([
    row('legacy', targetId, null, null),
    row('person', 'h2', targetId, null),
    row('overlap', targetId, targetId, targetId),
    row('other-org', targetId, targetId, targetId, 'other-org'),
    row('other-activity', targetId, targetId, targetId, org, 'other')
  ]);
  for (let offset = 0; offset < 4096; offset += 256) {
    await insert(Array.from({ length: 256 }, (_, j) => {
      const i = offset + j;
      return row('sample-' + i, 'old-' + i, 'person-' + i, 'assignment-' + i);
    }));
  }
  const expected = [saved.recordId, 'legacy', 'person', 'overlap'].sort();
  const ids = rows => rows.map(r => r.id).sort();
  assert.match(process.env.DB_NAME, /^load_score_[a-f0-9]+$/);
  const db = await mysql.createConnection({
    host: process.env.DB_HOST, port: Number(process.env.DB_PORT), database: process.env.DB_NAME,
    user: process.env.DB_USER, password: process.env.DB_PASSWORD, multipleStatements: true
  });
  try {
    // 仅在临时库重演旧库和重复部署；迁移与线上相同。
    const migration = readFileSync(path.join(__dirname, '../db/deploy/20261230200000_score_target_lookup.sql'), 'utf8');
    const [existing] = await db.query("SHOW INDEX FROM score_records WHERE Key_name='idx_sr_target_assignment'");
    if (existing.length) await db.query('ALTER TABLE score_records DROP INDEX idx_sr_target_assignment');
    assert.deepEqual(ids(await lookup()), expected);
    await db.query(migration);
    await db.query(migration);
    await db.query('ANALYZE TABLE score_records');

    const query = pool.query;
    let detailSql;
    try {
      pool.query = (sql, params) => {
        detailSql = [sql, params];
        return query.call(pool, sql, params);
      };
      const detail = await lookup('  job1 ');
      assert.deepEqual(ids(detail), expected);
      assert.ok(detail.find(r => r.id === saved.recordId).calculation_context_snapshot);
    } finally {
      pool.query = query;
    }
    const auth = await records.getTargetAuthorizationRecords(db, org, activityId, targetId);
    assert.deepEqual(ids(auth), expected);
    assert.deepEqual(Object.keys(auth[0]).sort(),
      ['id', 'revision_number', 'target_assignment_id', 'target_context_snapshot', 'target_person_id']);
    assert.deepEqual(ids(await records.getTargetAuthorizationRecords(db, 'other-org', activityId, targetId)), ['other-org']);
    assert.deepEqual(ids(await records.getTargetAuthorizationRecords(db, org, 'other', targetId)), ['other-activity']);
    assert.deepEqual(await lookup(' '), []);
    assert.deepEqual(await lookup('none'), []);

    const [plan] = await db.query('EXPLAIN ' + detailSql[0], detailSql[1]);
    const keys = plan.filter(r => r.table === 'score_records').map(r => r.key).sort();
    assert.deepEqual(keys, ['idx_sr_target', 'idx_sr_target_assignment', 'idx_sr_target_person']);
    assert.ok(plan.some(r => r.table === 'sr' && r.key === 'PRIMARY' && r.type === 'eq_ref'));
    console.log(JSON.stringify({ matched: auth.length, plan: plan.map(({ table, key, type, rows }) =>
      ({ table, key, type, rows })) }));
  } finally {
    await db.end();
  }
}));
