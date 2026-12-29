'use strict';

const assert = require('node:assert/strict');

if (!process.env.DEPLOY_TEST_DB_HOST) {
  console.log('未配置隔离数据库，未执行混合评分规则重评验收');
  process.exit(0);
}

// 评分走本机 HTTP。规则保存注入已验证管理员，使用实际路由、事务和查询。
require('./helpers/scoreSubmissionLoad')(async ({ post, pool, org, activityId }) => {
  const router = require('../src/modules/scoring/routes/rules');
  const { orgStorage } = require('../src/utils/orgContext');
  const rule = { id: 'r0', activityId, scorerDepartmentId: 'd0', scorerIdentityId: 'role',
    scorerSelection: 'conditions', scopeVersion: 2, allowSelfAssessment: false };
  const subjective = { templateId: 'template', mode: 'subjective', weight: 1, sortOrder: 1 };
  const objective = { templateId: 'other', mode: 'objective', weight: 1, sortOrder: 2 };
  const home = { scopeType: 'same_department_identity', targetIdentityId: 'role', templateConfigs: [subjective] };
  const extra = { scopeType: 'assignments', targetAssignmentIds: ['job19'], templateConfigs: [objective] };
  async function save(clauses, expected = 'success', token, batch = false) {
    const path = batch ? '/batchSaveRateRules' : '/saveRateRule';
    const handler = router.stack.find(layer => layer.route?.path === path).route.stack[0].handle;
    const input = { ...rule, clauses };
    const body = batch ? { rules: [input] } : input;
    if (token) Object.assign(body, { confirmRescore: true, rescoreToken: token });
    let result;
    await orgStorage.run(org, () => handler({ admin: { id: 'admin' }, body }, { json(data) { result = data; } }));
    assert.equal(result.status, expected, JSON.stringify(result));
    return result;
  }
  const entries = async () => (await pool.query(
    'SELECT * FROM score_objective_values WHERE org_id=? AND activity_id=?', [org, activityId]))[0];
  const seedEntry = target => pool.query(
    `INSERT INTO score_objective_values (org_id,activity_id,item_id,target_id,score,answers_json,imported_by)
     SELECT org_id,activity_id,id,?,8,'[8]','a0' FROM score_objective_items WHERE org_id=? AND activity_id=? AND rule_id=?`,
    [target, org, activityId, rule.id]);
  await pool.query("INSERT INTO score_question_templates (id,name,org_id) VALUES ('other','other',?)", [org]);
  await pool.query(`INSERT INTO score_questions (id,template_id,question,min_value,max_value,step_value,sort_order)
    VALUES ('other-q','other','Other',0,10,1,1)`);
  const reopen = () => post(0, 'getScoreFormData', { targetId: 'job1' });
  const form = await reopen();
  const first = await post(0, 'submitScoreRecord', { targetId: 'job1', clientRequestId: 'mixed-subject',
    templateConfigSignature: form.rule.templateConfigSignature,
    answers: form.templateBundle.questions.map((_, i) => ({ questionIndex: i + 1, score: 7 })) });
  async function checkPreserved() {
    const result = await reopen();
    assert.equal(result.existingRecord.id, first.recordId);
    assert.equal(result.existingRecord.revisionNumber, 1);
    assert.equal(result.readOnly, false);
    assert.deepEqual(result.templateBundle.questions.map(q => Number(q.score)), Array(10).fill(7));
  }
  assert.equal((await save([extra, home])).invalidatedRecordCount, 0);
  assert.equal((await post(0, 'getRateTargets', {})).targets.some(t => t.assignmentId === 'job19'), false);
  await checkPreserved();
  await seedEntry('job19');
  const weighted = { ...extra, templateConfigs: [{ ...objective, weight: 0.5 }] };
  assert.equal((await save([home, weighted], 'success', null, true)).invalidatedRecordCount, 0);
  assert.equal(Number((await entries())[0].score), 8);

  // 只改变客观范围。上次确认后又重录过，旧确认不能覆盖新数据。
  const moved = [home, { ...extra, targetAssignmentIds: ['job20'] }];
  const pending = (await save(moved, 'rescore_required')).impact;
  assert.deepEqual([pending.recordCount, pending.objectiveCount], [1, 1]);
  await pool.query('UPDATE score_objective_items SET revision=revision+1 WHERE org_id=? AND rule_id=?', [org, rule.id]);
  const retry = (await save(moved, 'rescore_required', pending.rescoreToken)).impact;
  assert.notEqual(retry.rescoreToken, pending.rescoreToken);
  assert.equal((await entries()).length, 1);
  assert.equal((await save(moved, 'success', retry.rescoreToken)).invalidatedRecordCount, 1);
  assert.equal((await entries()).length, 0);
  await checkPreserved();

  // 同一人对同一被评人主观评分并录入客观分。两份记录各计一次，人数与规则去重。
  assert.equal((await save([{ ...home, templateConfigs: [subjective, objective] }])).invalidatedRecordCount, 0);
  await seedEntry('job1');
  const onlyObjective = [{ ...home, templateConfigs: [{ ...subjective, mode: 'objective' }] }];
  const both = (await save(onlyObjective, 'rescore_required')).impact;
  assert.deepEqual([both.recordCount, both.objectiveCount, both.ruleCount, both.scorerCount, both.targetCount],
    [2, 1, 1, 1, 1]);
  await checkPreserved();
  assert.equal((await save(onlyObjective, 'success', both.rescoreToken)).invalidatedRecordCount, 2);
  assert.equal((await entries()).length, 0);
  const [[remaining]] = await pool.query('SELECT COUNT(*) n FROM score_records WHERE org_id=? AND id=?',
    [org, first.recordId]);
  assert.equal(Number(remaining.n), 0);
  console.log('混合规则新增、改权重、改范围和改模式的记录保留、重评去重与二次确认通过');
}).catch(error => { console.error(error); process.exitCode = 1; });
