'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');

test('多模板答卷按规则顺序展示和提交，重开沿用历史题目，首次提交保留版本校验', {
  skip: !process.env.DEPLOY_TEST_DB_HOST
}, async () => require('./helpers/scoreSubmissionLoad')(async ({ post, pool, org, activityId }) => {
  // 模板编号、插入顺序和显示次序都不同，题目也按倒序写入。
  const configs = [['z-first', 1], ['a-last', 4], ['m-second', 2]];
  await pool.query("UPDATE clause_template_configs SET sort_order=3 WHERE id='cc0' AND org_id=?", [org]);
  await pool.query('INSERT INTO score_question_templates (id,name,description,org_id) VALUES ?',
    [configs.map(([id]) => [id, id, 'description-' + id, org])]);
  await pool.query(`INSERT INTO clause_template_configs
    (id,clause_id,sort_order,template_id,weight,org_id) VALUES ?`,
  [configs.map(([id, order]) => [id, 'cl0', order, id, order / 2, org])]);
  const options = [0, 3.5, 8, 10];
  await pool.query(`INSERT INTO score_questions
    (id,template_id,sort_order,question,weight,score_label,min_value,start_value,max_value,step_value,allow_unknown,score_options_json)
    VALUES ?`, [configs.flatMap(([id]) => [2, 1].map(n => [
    id + n, id, n, id + n, n, 'label-' + n, 0, 0, 10, 0.5, 1, JSON.stringify(options)
  ]))]);

  const templateModel = require('../src/modules/scoring/models/scoreTemplate');
  const questionModel = require('../src/modules/scoring/models/scoreQuestion');
  await pool.query('INSERT INTO organizations(id,name) VALUES (?,?)', ['other-org', 'other']);
  await pool.query('INSERT INTO score_question_templates(id,name,org_id) VALUES (?,?,?)',
    ['other-template', 'other', 'other-org']);
  await pool.query(`INSERT INTO score_questions
    (id,template_id,question,min_value,max_value,step_value,allow_unknown,sort_order)
    VALUES ('other-q','other-template','other',0,10,1,0,1)`);
  const visible = await templateModel.getForScoring(org, [{ templateId: 'z-first' }, { templateId: 'other-template' }]);
  assert.deepEqual([...visible.keys()], ['z-first']);
  assert.deepEqual(await questionModel.getByTemplateIds(org, ['other-template']), []);

  const counts = {};
  let directoryReads = 0;
  const query = pool.query;
  let stage = '';
  pool.query = function(sql, args) {
    if (stage && /FROM\s+score_(?:question_templates|questions)\b/i.test(sql)) counts[stage]++;
    if (stage && /\bFROM\s+(?:departments|identities|work_groups|identity_nature_links|identity_nature_states)\s+WHERE\s+org_id\s*=/i.test(sql)) {
      directoryReads++;
    }
    return query.call(this, sql, args);
  };
  const run = async (label, route, payload, expected) => {
    stage = label;
    counts[label] = 0;
    try { return await post(0, route, payload, expected); }
    finally { stage = ''; }
  };
  try {
    const targetId = 'job1';
    const list = await run('targets', 'getRateTargets', {});
    assert.equal(list.scorer.department, 'd0');
    assert.equal(list.scorer.identity, 'role');
    assert.equal(list.targets.find(row => row.id === targetId).workGroup, 'group');
    assert.equal(list.targets.find(row => row.id === 'job4').workGroup, '');
    const form = await run('form', 'getScoreFormData', { targetId });
    assert.equal(form.rule.clauseTargetIdentity, 'role');
    assert.equal(form.target.assignmentLabel, list.targets.find(row => row.id === targetId).assignmentLabel);
    const ids = ['z-first', 'm-second', 'template', 'a-last'];
    const { templates, questions } = form.templateBundle;
    assert.deepEqual(templates.map(t => t.id), ids);
    assert.deepEqual(templates.map(t => t.weight), [0.5, 1, 1, 2]);
    assert.equal(templates[0].description, 'description-z-first');
    assert.equal(questions.length, 16);
    assert.deepEqual(questions.map(q => q.question), [
      'z-first1', 'z-first2', 'm-second1', 'm-second2',
      ...Array.from({ length: 10 }, (_, i) => 'Q' + i), 'a-last1', 'a-last2'
    ]);
    assert.deepEqual(questions.filter(q => q.showTemplateHeader).map(q => q.templateId), ids);
    assert.deepEqual(questions[0].scoreOptions, options);
    assert.equal(questions[1].scoreLabel, 'label-2');
    assert.equal(questions[1].questionWeight, 2);
    // 同一组配置在批量读取改造前返回的版本。更新服务时，已打开的问卷仍可提交。
    const previousSignature = 'v3:c7662f6ba528f90f2caab5232f56313969907917baa70317527ccd643f1af133';
    assert.equal(form.rule.templateConfigSignature, previousSignature);
    const payload = {
      activityId, targetId, clientRequestId: 'multi-template',
      templateConfigSignature: previousSignature,
      answers: questions.map((q, i) => i === 3 ? { questionIndex: i + 1, unknown: true }
        : { questionIndex: i + 1, score: q.scoreOptions.length ? options[i % options.length] : i % 11 })
    };
    const saved = await run('submit', 'submitScoreRecord', payload);
    const historical = await run('reopen', 'getScoreFormData', { targetId });
    assert.equal(historical.existingRecord.id, saved.recordId);
    assert.equal(historical.rule.templateConfigSignature, form.rule.templateConfigSignature);
    assert.deepEqual(historical.templateBundle.questions.map(q => q.question), questions.map(q => q.question));
    assert.deepEqual(historical.templateBundle.questions.map(q => q.isUnknown ? null : Number(q.score)),
      payload.answers.map(a => a.unknown ? null : a.score));
    await pool.query("UPDATE score_questions SET weight=5 WHERE id='m-second1'");
    await run('changed', 'submitScoreRecord', { ...payload, targetId: 'job2',
      clientRequestId: 'changed-template' }, 'template_mismatch');
    await pool.query("DELETE FROM score_questions WHERE template_id='a-last'");
    await run('missing', 'getScoreFormData', { targetId: 'job2' }, 'missing_template');
    const [[row]] = await pool.query('SELECT COUNT(*) AS n FROM score_records WHERE activity_id=? AND org_id=?', [activityId, org]);
    assert.equal(row.n, 1);
    console.log(JSON.stringify({ counts, signature: form.rule.templateConfigSignature }));
    assert.equal(directoryReads, 0);
    assert.deepEqual(counts, { targets: 0, form: 2, submit: 2, reopen: 0, changed: 2, missing: 2 });
  } finally {
    pool.query = query;
  }
}));
