'use strict';

const assert = require('node:assert/strict');

if (!process.env.DEPLOY_TEST_DB_HOST) {
  console.log('未配置隔离数据库，未执行评分提交重放验收');
  process.exit(0);
}

// 真实 HTTP 与临时 MySQL 库。通过同一请求号区分重试和另一张首次填写页面。
require('./helpers/scoreSubmissionLoad')(async ({ post, pool, org, activityId }) => {
  const read = targetId => post(0, 'getScoreFormData', { targetId });
  const submit = (body, expected) => post(0, 'submitScoreRecord', body, expected);
  const input = (form, clientRequestId, lastScore) => ({
    activityId, targetId: form.target.assignmentId, clientRequestId,
    templateConfigSignature: form.rule.templateConfigSignature,
    existingRecordId: form.existingRecord?.id || '',
    existingRecordRevision: form.existingRecord?.revisionNumber || 0,
    answers: form.templateBundle.questions.map((q, i, all) => i === 0
      ? { questionIndex: 1, unknown: true }
      : { questionIndex: i + 1, score: i === all.length - 1 ? lastScore : i === 1 ? 0 : '8' })
  });
  const check = async (id, revision, score) => {
    const form = await read('job1');
    assert.equal(form.existingRecord.id, id);
    assert.equal(form.existingRecord.revisionNumber, revision);
    const questions = form.templateBundle.questions;
    assert.equal(questions.length, 10);
    assert.equal(questions[0].isUnknown, true);
    assert.equal(questions[1].isUnknown, false);
    assert.deepEqual(questions.slice(1).map(q => Number(q.score)), [0, 8, 8, 8, 8, 8, 8, 8, score]);
    return form;
  };
  const first = await read('job1');
  for (const [i, value] of [null, '', '  ', false, true, [], [7], {}, '0x1'].entries()) {
    await submit(input(first, 'bad-' + i, value), 'invalid_score');
  }
  assert.equal((await read('job1')).existingRecord, null);
  const create = input(first, 'first', '0');
  const saved = await submit(create);
  assert.deepEqual(await submit(create), saved);
  await submit(input(first, 'other-first-page', 3), 'score_revision_conflict');
  const loaded = await check(saved.recordId, 1, 0);

  const invalid = input(loaded, 'invalid-edit', 99);
  const rejected = await submit(invalid, 'invalid_score');
  assert.deepEqual(await submit(invalid, 'invalid_score'), rejected);
  await submit(input(loaded, 'null-edit', null), 'invalid_score');
  await check(saved.recordId, 1, 0);

  // 旧版修改校验失败时曾留下空响应，不能用资源摘要冒充已提交记录号。
  const [reset] = await pool.query(`UPDATE request_deduplication SET response_json=NULL
    WHERE org_id=? AND actor_key=? AND operation_type=? AND client_request_id=?`,
  [org, 'score-subject:assignment:job0', 'submit_score', invalid.clientRequestId]);
  assert.equal(reset.affectedRows, 1);
  const pending = await submit(invalid, 'request_in_progress');
  assert.equal(pending.recordId, undefined);
  await check(saved.recordId, 1, 0);

  const edit = input(loaded, 'new-edit', 6);
  const changed = await submit(edit);
  assert.equal(changed.revisionNumber, 2);
  assert.deepEqual(await submit(edit), changed);
  const updated = await check(saved.recordId, 2, 6);
  // 已发布客户端发送版本但没有新标记。旧页不得覆盖，重新打开后可以继续改分。
  const oldPage = input(loaded, 'stale-legacy', 5);
  const stale = await submit(oldPage, 'score_revision_conflict');
  await submit({ ...oldPage, clientRequestId: 'stale-string', existingRecordRevision: '1' }, 'score_revision_conflict');
  await check(saved.recordId, 2, 6);
  await submit(input(updated, 'reopen', 5));
  assert.deepEqual(await submit(oldPage, 'score_revision_conflict'), stale);
  // 更早的客户端可能完全不发送这两项。
  const legacy = input(loaded, 'legacy', 4);
  delete legacy.existingRecordId;
  delete legacy.existingRecordRevision;
  await submit(legacy);
  const opened = await check(saved.recordId, 4, 4);
  // 两端同时打开。新版只有复核、重新提交后才能修改新分数，旧页直接提交也不能覆盖。
  const strict = (form, key, score) => ({ ...input(form, key, score), checkRecordRevision: true });
  const a = strict(opened, 'checked-first', 9);
  const receipt = await submit(a);
  assert.equal(receipt.revisionNumber, 5);
  const b = strict(opened, 'checked-stale', 4);
  b.answers[1].score = 2;
  const conflict = await submit(b, 'score_revision_conflict');
  await submit(strict(opened, 'checked-idle', 4), 'score_revision_conflict');
  const fresh = await check(saved.recordId, 5, 9);
  await submit({ ...strict(fresh, 'checked-missing-id', 7), existingRecordId: '' }, 'invalid_params');
  await submit({ ...strict(fresh, 'checked-missing-rev', 7), existingRecordRevision: undefined }, 'invalid_params');
  await submit({ ...strict(fresh, 'checked-wrong-id', 7), existingRecordId: 'other' }, 'score_revision_conflict');
  const retry = strict(fresh, 'checked-confirmed', 7);
  const confirmed = await submit(retry);
  assert.equal(confirmed.revisionNumber, 6);
  assert.deepEqual(await submit(a), receipt);
  assert.deepEqual(await submit(b, 'score_revision_conflict'), conflict);
  assert.deepEqual(await submit(retry), confirmed);
  const sameVersion = await check(saved.recordId, 6, 7);
  const concurrent = [strict(sameVersion, 'race-left', 2), strict(sameVersion, 'race-right', 5)];
  const replies = await Promise.all(concurrent.map(body => submit(body, ['success', 'score_revision_conflict'])));
  assert.deepEqual(replies.map(r => r.status).sort(), ['score_revision_conflict', 'success']);
  const winner = replies.findIndex(r => r.status === 'success');
  assert.equal(replies[winner].revisionNumber, 7);
  for (const [i, body] of concurrent.entries()) {
    assert.deepEqual(await submit(body, replies[i].status), replies[i]);
  }
  await check(saved.recordId, 7, concurrent[winner].answers.at(-1).score);

  // 在独立目标模拟首次提交的旧空响应，再核对规则调整作废后不会重放已删除记录。
  const other = input(await read('job2'), 'second-first', 2);
  await submit({ ...other, clientRequestId: create.clientRequestId }, 'invalid_params');
  const second = await submit(other);
  const otherEdit = input(await read('job2'), 'second-edit', 3);
  const otherChanged = await submit(otherEdit);
  assert.deepEqual(await submit(otherEdit), otherChanged);

  // 固定交错顺序。路由读完答案后、进入更新事务前，另一事务已作废该记录。
  const answerModel = require('../src/modules/scoring/models/scoreAnswer');
  const originalRead = answerModel.getByRecordId;
  let removed = false;
  try {
    answerModel.getByRecordId = async id => {
      const rows = await originalRead(id);
      assert.equal(id, second.recordId);
      assert.equal(rows.length, 10);
      await pool.withTransaction(async conn => {
        await conn.query('DELETE FROM score_answers WHERE org_id=? AND record_id=?', [org, id]);
        const [result] = await conn.query('DELETE FROM score_records WHERE org_id=? AND activity_id=? AND id=?', [org, activityId, id]);
        assert.equal(result.affectedRows, 1);
      });
      removed = true;
      return rows;
    };
    await submit(otherEdit, 'score_revision_conflict');
    assert.equal(removed, true);
  } finally {
    answerModel.getByRecordId = originalRead;
  }
  await submit(other, 'score_revision_conflict');
  await pool.query(`UPDATE request_deduplication SET response_json=NULL
    WHERE org_id=? AND actor_key=? AND operation_type=? AND client_request_id=?`,
  [org, 'score-subject:assignment:job0', 'submit_score', other.clientRequestId]);
  assert.equal((await submit(other, 'request_in_progress')).recordId, undefined);
  assert.equal((await read('job2')).existingRecord, null);
  await submit({ ...other, clientRequestId: 'second-retry' });
  assert.equal((await read('job2')).existingRecord.revisionNumber, 1);
  console.log('评分首次提交、拒绝与重放、空结果、并发首填、并发改分、旧版修改及作废后重试回读通过。');
}).catch(error => { console.error(error); process.exitCode = 1; });
