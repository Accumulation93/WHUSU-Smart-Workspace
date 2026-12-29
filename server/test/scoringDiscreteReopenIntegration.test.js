'use strict';

const assert = require('node:assert/strict');
const { formatScoreNumber } = require('../src/modules/scoring/utils/scoringScoreOptions');

if (!process.env.DEPLOY_TEST_DB_HOST) {
  console.log('未配置隔离数据库，未执行离散分值回读验收');
  process.exit(0);
}

require('./helpers/scoreSubmissionLoad')(async ({ post, pool, org, activityId }) => {
  const options = [0, 5, 5.5, 5.75, 10];
  await pool.query(`UPDATE score_questions q JOIN score_question_templates t ON t.id=q.template_id
    SET q.score_options_json=? WHERE t.org_id=? AND t.id='template' AND q.sort_order<=5`,
  [JSON.stringify(options), org]);
  const read = () => post(0, 'getScoreFormData', { targetId: 'job1' });
  const form = await read();
  const saved = await post(0, 'submitScoreRecord', {
    targetId: 'job1', activityId, existingRecordId: '', existingRecordRevision: 0,
    clientRequestId: 'discrete-reopen',
    templateConfigSignature: form.rule.templateConfigSignature,
    answers: form.templateBundle.questions.map((q, i) => i === 4
      ? { questionIndex: i + 1, unknown: true }
      : { questionIndex: i + 1, score: i < 4 ? options[i] : 8 })
  });
  const loaded = await read();
  assert.equal(loaded.existingRecord.id, saved.recordId);
  const questions = loaded.templateBundle.questions;
  assert.equal(questions[4].isUnknown, true);
  assert.equal(Number(questions[5].score), 8);
  for (const [i, question] of questions.slice(0, 4).entries()) {
    assert.deepEqual(question.scoreOptions, options);
    assert.equal(question.isUnknown, false);
    assert.equal(question.score, formatScoreNumber(options[i]));
    assert.equal(question.scoreOptions.map(formatScoreNumber).filter(option => option === question.score).length, 1);
  }
  console.log('离散分值 0、5、5.5、5.75 保存并重开后均能唯一选中，保留不了解和连续题。');
}).catch(error => { console.error(error); process.exitCode = 1; });
