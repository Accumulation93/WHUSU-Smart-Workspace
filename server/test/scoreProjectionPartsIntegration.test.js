'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');

const digest = data => crypto.createHash('sha256').update(data).digest();
const part = (id, text) => {
  const payload = Buffer.from(text);
  return { partKey: digest(id).toString('hex'), payload, checksum: digest(payload) };
};
const directory = parts => {
  const entries = parts.map(row => [row.partKey, row.checksum.toString('hex')]);
  const payload = Buffer.from(JSON.stringify({ entries }));
  return { entries, checksum: digest(payload), payload };
};

test('成绩目录和个人分块原子写入，首写竞争、同版本修复和晚到请求互不覆盖', {
  skip: !process.env.DEPLOY_TEST_DB_HOST
}, async () => require('./helpers/scoreSubmissionLoad')(async ({ pool, org, activityId }) => {
  const migration = fs.readFileSync(path.join(__dirname, '../db/deploy/20261230200100_score_projection_parts.sql'), 'utf8');
  await pool.query(migration);
  await pool.query(migration);
  const { FORMAT, readParts, checkParts, saveParts } = require('../src/modules/scoring/models/scoreProjectionParts');
  const revision = { org: '9007199254740993', global: '7' };
  const save = (base, head, changes, removed = [], rev = revision) => saveParts(
    org, activityId, rev, head.checksum, head.payload, !base, base?.checksum, changes, removed);
  const read = () => readParts(pool, org, activityId);
  const check = async expected => {
    const [[head]] = await pool.query(
      'SELECT checksum,payload FROM scoring_result_projections WHERE org_id=? AND activity_id=? AND format_version=?',
      [org, activityId, FORMAT]);
    assert.deepEqual(head, { checksum: expected.checksum, payload: expected.payload });
    assert.equal(await checkParts(pool, org, activityId, expected.entries), true);
  };

  // 多批首写。并发写入相同或不同的目录，必须且只能有一个成功。
  const rows = Array.from({ length: 140 }, (_, i) => part('person' + i, 'v' + i));
  const candidates = Array.from({ length: 16 }, (_, i) => [part('person0', 'winner' + i), ...rows.slice(1)]);
  const writes = await Promise.all(candidates.map(data => save(null, directory(data), data)));
  assert.equal(writes.filter(Boolean).length, 1);
  const stored = candidates[writes.indexOf(true)];
  const first = directory(stored);
  await check(first);
  // 分块键重复应在写入前终止，不向外抛出带内部标识的提示文本。
  await assert.rejects(save(first, first, [stored[0], stored[0]]), {
    name: 'TypeError', code: 'invalid_projection_part', message: ''
  });
  await check(first);
  assert.equal((await read()).length, stored.length);
  assert.deepEqual(await readParts(pool, 'outside', activityId), []);
  assert.equal(await saveParts('outside', activityId, revision, first.checksum, first.payload, true, null, stored), false);
  assert.equal(await checkParts(pool, org, activityId, first.entries.slice(1)), false);
  assert.equal(await checkParts(pool, org, activityId, first.entries.concat([first.entries[0]])), false);

  // 不允许将未变更的个人分块也拿去更新。
  const edited = part('person0', 'changed');
  const next = directory([edited, ...stored.slice(1)]);
  await pool.query(`CREATE TRIGGER protect_parts BEFORE UPDATE ON scoring_result_projection_parts
    FOR EACH ROW BEGIN IF OLD.part_key<>? THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='unexpected_update'; END IF; END`,
  [edited.partKey]);
  assert.equal(await save(first, next, [edited]), true);
  await check(next);
  await pool.query('DROP TRIGGER protect_parts');
  assert.equal(await save(first, first, [stored[0]]), false);
  assert.equal(await save(next, first, [stored[0]], [], { org: '9007199254740992', global: '8' }), false);
  assert.equal(await save(next, first, [stored[0]], [], { org: '9007199254740994', global: '6' }), false);
  await check(next);

  // 已更新目录且删除了旧块之后发生错误，整个事务都必须回滚。
  const added = part('extra', 'extra');
  const removed = stored.slice(1).map(row => row.partKey);
  const last = directory([edited, added]);
  await pool.query(`CREATE TRIGGER reject_extra BEFORE INSERT ON scoring_result_projection_parts
    FOR EACH ROW SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='fixture'`);
  await assert.rejects(save(next, last, [added], removed), { code: 'ER_SIGNAL_EXCEPTION' });
  await check(next);
  await pool.query('DROP TRIGGER reject_extra');
  assert.equal(await save(next, last, [added], removed), true);
  await check(last);

  await pool.query(`UPDATE scoring_result_projection_parts SET payload='bad'
    WHERE org_id=? AND activity_id=? AND format_version=? AND part_key=?`, [org, activityId, FORMAT, edited.partKey]);
  assert.equal(await checkParts(pool, org, activityId, last.entries), false);
  assert.equal(await save(last, last, [edited]), true);
  await check(last);
  await pool.query('DELETE FROM scoring_result_projections WHERE org_id=? AND activity_id=? AND format_version=?',
    [org, activityId, FORMAT]);
  assert.deepEqual(await read(), []);
  assert.equal(await save(last, last, [edited]), false);
}));
