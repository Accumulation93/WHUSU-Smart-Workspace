'use strict';

const assert = require('node:assert/strict');

if (!process.env.DEPLOY_TEST_DB_HOST) {
  console.log('未配置隔离数据库，未执行活动“不了解”额度验收');
  process.exit(0);
}

// 复用压测的独立临时库与 HTTP 登录夹具。5 名同组成员中排除本人，每份仅前 5 题可选“不了解”。
require('./helpers/scoreSubmissionLoad')(async ({ post, pool, org, activityId }) => {
  await pool.query("UPDATE membership_assignments SET work_group_id='group' WHERE org_id=? AND id='job4'", [org]);
  await pool.query("UPDATE rate_rule_clauses SET scope_type='same_work_group_identity' WHERE org_id=? AND id='cl0'", [org]);
  await pool.query(`UPDATE score_questions q JOIN score_question_templates t ON t.id=q.template_id
    SET q.allow_unknown=0 WHERE t.org_id=? AND t.id='template' AND q.sort_order>5`, [org]);
  const { targets } = await post(0, 'getRateTargets', {});
  const targetIds = targets.map(row => row.assignmentId).sort();
  assert.deepEqual(targetIds, ['job1', 'job2', 'job3', 'job4']);
  const read = targetId => post(0, 'getScoreFormData', { targetId });
  const forms = await Promise.all(targetIds.map(read));
  const [first, second, third, fourth] = targetIds;
  const exceeded = 'unknown_ratio_exceeded';
  const submit = (form, unknownCount, clientRequestId, expected, actor = 0) => post(actor, 'submitScoreRecord', {
    activityId, targetId: form.target.assignmentId, clientRequestId,
    templateConfigSignature: form.rule.templateConfigSignature,
    existingRecordId: form.existingRecord?.id,
    existingRecordRevision: form.existingRecord?.revisionNumber,
    answers: form.templateBundle.questions.map((q, i) => (Array.isArray(unknownCount) ? unknownCount.includes(i) : i < unknownCount)
      ? { questionIndex: i + 1, unknown: true } : { questionIndex: i + 1, score: 8 })
  }, expected);
  const checkLimit = response => {
    assert.equal(response.status, exceeded);
    assert.equal(response.scopeType, 'scorer_activity_total');
    assert.equal(response.unknownEligibleCount, 20);
    assert.equal(response.unknownCount, 4);
    assert.equal(response.unknownPercent, 20);
    assert.equal(response.unknownRatioLimit, 15);
  };

  // 首份 2/5 超过单份的 15%，全活动仅 2/20。评分与结果统计都必须保留这份记录。
  const saved = await submit(forms[0], 2, 'quota-first');
  const loaded = await read(first);
  assert.equal(loaded.existingRecord.id, saved.recordId);
  assert.equal(loaded.templateBundle.questions.filter(q => q.isUnknown).length, 2);
  const { computeValidScoreMap } = require('../src/modules/scoring/utils/scoreCalc');
  const { loadActivityEligiblePlan } = require('../src/modules/scoring/services/activityUnknownBudget');
  const expectedPairs = forms.map(form => ({
    scorerAssignmentId: form.scorer.assignmentId, targetId: form.target.assignmentId,
    templateConfigs: form.templateBundle.templates.map(t => ({ templateId: t.id }))
  }));
  const activityEligiblePlan = await loadActivityEligiblePlan({ orgId: org, expectedPairs, connection: pool });
  const results = await computeValidScoreMap(activityId, org, { connection: pool, activityEligiblePlan });
  assert.equal(results.diagnostics.acceptedRecords, 1);
  assert.equal(results.finalScoreMap.get(first)?.finalScore, 64);
  const policy = results.unknownRatioSummary.policies.find(item => item.scopeType === 'scorer_activity_total');
  assert.equal(policy.unknownEligibleCount, 20);
  assert.equal(policy.unknownPercent, 10);
  assert.equal(policy.exceeded, false);

  // 同一评分人同时提交不同问卷争用最后 1 题。只允许 3/20 的请求成功。
  const race = await Promise.all([1, 2].map(i =>
    submit(forms[i], 1, 'quota-race-' + i, ['success', exceeded])));
  assert.deepEqual(race.map(r => r.status).sort(), ['success', exceeded]);
  checkLimit(race.find(r => r.status === exceeded));
  const [winner, loser] = race[0].status === 'success' ? [second, third] : [third, second];
  assert.equal((await read(winner)).templateBundle.questions.filter(q => q.isUnknown).length, 1);
  assert.equal((await read(loser)).existingRecord, null);
  checkLimit(await submit(loaded, 3, 'quota-edit-reject', exceeded));
  const unchanged = await read(first);
  assert.equal(unchanged.existingRecord.revisionNumber, 1);
  assert.equal(unchanged.templateBundle.questions.filter(q => q.isUnknown).length, 2);

  const revised = await submit(unchanged, 1, 'quota-release');
  assert.equal(revised.revisionNumber, 2);
  await submit(await read(loser), 1, 'quota-retry');
  checkLimit(await submit(forms[3], 1, 'quota-over', exceeded));
  assert.equal((await read(fourth)).existingRecord, null);
  const [[stored]] = await pool.query(`SELECT COUNT(DISTINCT r.id) records, SUM(a.is_unknown) unknowns
    FROM score_records r JOIN score_answers a ON a.org_id=r.org_id AND a.record_id=r.id
    WHERE r.org_id=? AND r.activity_id=? AND r.scorer_assignment_id=?`, [org, activityId, 'job0']);
  assert.equal(Number(stored.records), 3);
  assert.equal(Number(stored.unknowns), 3);
  // 另一位评分人的第一份问卷先选满全部可选题。额外两名指定成员各用两张模板，
  // 总可选题数应为 4×5 + 2×(5+3) = 36，最多 5 题。不得借用上一位的已用量。
  await pool.query('INSERT INTO score_question_templates (id,name,org_id) VALUES (?,?,?)', ['extra','extra',org]);
  await pool.query(`INSERT INTO score_questions (id,template_id,question,min_value,max_value,step_value,allow_unknown,sort_order)
    VALUES ?`, [[1,2,3].map(i => ['extra'+i,'extra','Extra '+i,0,10,1,1,i])]);
  await pool.query(`INSERT INTO rate_rule_clauses (id,rule_id,scope_type,target_assignment_ids,org_id)
    VALUES (?,?,?,?,?)`, ['extra-clause','r0','assignments',JSON.stringify(['job5','job6']),org]);
  await pool.query(`INSERT INTO clause_template_configs (id,clause_id,template_id,sort_order,org_id)
    VALUES ?`, [[['extra1','extra-clause','template',1,org],['extra2','extra-clause','extra',2,org]]]);
  const readOther = targetId => post(1, 'getScoreFormData', { targetId });
  const firstFull = await submit(await readOther('job0'), 5, 'full-first', 'success', 1);
  const firstRead = await readOther('job0');
  assert.equal(firstRead.existingRecord.id, firstFull.recordId);
  assert.equal(firstRead.templateBundle.questions.filter(q => q.isUnknown).length, 5);
  const overflow = await submit(await readOther('job5'), 1, 'over-mixed', exceeded, 1);
  assert.equal(overflow.unknownEligibleCount, 36);
  assert.equal(overflow.unknownCount, 6);
  assert.equal((await readOther('job5')).existingRecord, null);

  // 同一规则原样重存，先后收到的两份问卷使用不同的政策编号。
  const ratio = require('../src/modules/scoring/models/unknownRatioPolicy');
  const resave = async () => {
    await ratio.replaceForRule(pool, org, 'r0', [
      { scopeType: 'scorer_total', templateIds: ['template', 'extra'], maxPercent: 15 }
    ]);
    return (await ratio.getByRuleIds(['r0'], org, pool))[0].id;
  };
  const readThird = targetId => post(2, 'getScoreFormData', { targetId });
  const originalPolicyId = await resave();
  await submit(await readThird('job0'), 4, 'before-resave', 'success', 2);
  assert.equal((await readThird('job0')).templateBundle.questions.filter(q => q.isUnknown).length, 4);
  const newPolicyId = await resave();
  assert.notEqual(newPolicyId, originalPolicyId);
  await submit(await readThird('job1'), 0, 'after-resave', 'success', 2);
  const edit = await submit(await readThird('job0'), 5, 'edit-after-resave', 'success', 2);
  assert.equal(edit.revisionNumber, 2);
  assert.equal((await readThird('job0')).templateBundle.questions.filter(q => q.isUnknown).length, 5);
  const ruleOverflow = await submit(await readThird('job1'), 1, 'over-after-resave', exceeded, 2);
  assert.equal(ruleOverflow.scopeType, 'scorer_total');
  assert.deepEqual([ruleOverflow.unknownCount, ruleOverflow.unknownEligibleCount], [6, 36]);
  assert.equal((await readThird('job1')).templateBundle.questions.filter(q => q.isUnknown).length, 0);
  const rulePlan = await loadActivityEligiblePlan({
    orgId: org, connection: pool,
    expectedPairs: ['job0', 'job1', 'job3', 'job4', 'job5', 'job6'].map((targetId, index) => ({
      ruleId: 'r0', scorerAssignmentId: 'job2', targetId,
      templateConfigs: index < 4 ? [{ templateId: 'template' }] : [{ templateId: 'template' }, { templateId: 'extra' }]
    }))
  });
  const recomputed = await computeValidScoreMap(activityId, org, { connection: pool, activityEligiblePlan: rulePlan });
  const totals = recomputed.unknownRatioSummary.policies.filter(item => item.scopeType === 'scorer_total');
  assert.equal(totals.length, 1);
  assert.deepEqual([totals[0].unknownCount, totals[0].unknownEligibleCount, totals[0].violatingScorerCount],
    [5, 36, 0], '修改旧问卷和结果统计均按整条规则判断 15% 上限');
  // 限制仅选择 extra 模板时，规则分母为两人各 3 题，不借用另一模板的 30 题。
  await ratio.replaceForRule(pool, org, 'r0', [
    { scopeType: 'scorer_total', templateIds: ['extra'], maxPercent: 50 }
  ]);
  const readFourth = targetId => post(3, 'getScoreFormData', { targetId });
  const extraForm = await readFourth('job5');
  const firstExtra = extraForm.templateBundle.questions.findIndex(q => q.templateId === 'extra');
  assert.ok(firstExtra > 0);
  const allExtra = [firstExtra, firstExtra + 1, firstExtra + 2];
  await submit(extraForm, allExtra, 'selected-template-first', 'success', 3);
  const overExtra = await submit(await readFourth('job6'), [firstExtra], 'selected-template-over', exceeded, 3);
  assert.deepEqual([overExtra.scopeType, overExtra.unknownCount, overExtra.unknownEligibleCount], ['scorer_total', 4, 6]);
  assert.equal((await readFourth('job6')).existingRecord, null);
  await submit(await readFourth('job5'), allExtra.slice(1), 'selected-template-release', 'success', 3);
  const last = await Promise.all([
    submit(await readFourth('job5'), allExtra, 'selected-template-edit', ['success', exceeded], 3),
    submit(await readFourth('job6'), [firstExtra], 'selected-template-new', ['success', exceeded], 3)
  ]);
  assert.deepEqual(last.map(item => item.status).sort(), ['success', exceeded]);
  assert.equal(last.find(item => item.status === exceeded).scopeType, 'scorer_total');
  const readbacks = await Promise.all(['job5', 'job6'].map(readFourth));
  assert.equal(readbacks.flatMap(form => form.templateBundle.questions).filter(q => q.isUnknown).length, 3);
  console.log('活动累计额度 HTTP 验收通过，首份保留得分，最后 1 题并发争用、改分释放与超限回读正确。');
}).catch(error => { console.error(error); process.exitCode = 1; });
