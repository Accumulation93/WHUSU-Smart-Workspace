'use strict';
const assert = require('node:assert/strict');

module.exports = async function checkScope({ pool, post, ruleForm, scoringTodos, submission, grant, revoke }) {
  const access = await grant('核对范围', ['scoring.rules.read']);
  const assignment = 'audit-assignment';
  const readRule = async () => (await post('listRateRules', { activityId: ruleForm.activityId })).rules.find(row => row.id === ruleForm.id);
  const clause = ruleForm.clauses[0];
  const criteria = { departmentIds: ['audit-department'], identityIds: ['audit-identity'], workGroupIds: null, natureIds: ['staff'] };
  const targetCriteria = { departmentIds: 'same', workGroupIds: null, identityIds: 'same', natureIds: 'same' };
  const input = { ...ruleForm, scopeVersion: 2, scorerSelection: 'criteria', scorerCriteria: criteria,
    clauses: [{ ...clause, scopeType: 'criteria', targetCriteria }] };
  const save = async body => {
    const response = await post('saveRateRule', body);
    assert.equal(response.status, 'success', JSON.stringify(response));
    assert.equal(response.id, ruleForm.id);
  };
  await pool.query("INSERT INTO work_groups(id,org_id,department_id,name) VALUES ('scope-test-group','submit-a','audit-department','测试组')");
  await pool.query("UPDATE membership_assignments SET work_group_id='scope-test-group' WHERE id=? AND org_id='submit-a'", [assignment]);
  await save(input);
  assert.deepEqual((await readRule()).scorerCriteria, criteria);
  assert.deepEqual((await readRule()).clauses[0].targetCriteria, targetCriteria);
  assert.equal((await post('saveRateRule', ruleForm)).status, 'invalid_params');
  assert.equal((await post('saveRateRule', { ...input, scorerCriteria: {} })).status, 'invalid_params');
  assert.equal((await post('saveRateRule', { ...input, scorerCriteria: { ...criteria, workGroupIds: ['foreign-group'] } })).status, 'invalid_params');
  const byId = { ...clause, scopeType: 'assignments', targetAssignmentIds: [assignment] };
  assert.equal((await post('saveRateRule', { ...input, clauses: [...input.clauses, byId] })).status, 'duplicate_clause');
  assert.deepEqual((await readRule()).clauses[0].targetCriteria, targetCriteria);
  await save({ ...input, scorerSelection: 'assignments', scorerAssignmentIds: [assignment], clauses: [byId] });
  assert.deepEqual((await readRule()).clauses[0].targetAssignmentIds, [assignment]);
  const grouped = { ...input, scorerCriteria: { ...criteria, departmentIds: null, identityIds: null },
    clauses: [{ ...clause, scopeType: 'criteria', targetCriteria: { ...targetCriteria, workGroupIds: ['scope-test-group'] } }] };
  const usage = async (type, id) => {
    const rows = await require('../../src/core/services/dictionaryUsage').countUsage(type, id, 'submit-a', pool);
    return rows.find(row => row.category === 'scoring_rules')?.count || 0;
  };
  assert.equal(await usage('work_group', 'scope-test-group'), 0);
  await save(grouped);
  assert.equal(await usage('work_group', 'scope-test-group'), 1);
  const beforeRestore = await usage('department', 'audit-department');
  assert.equal((await scoringTodos(true)).length, 1);
  const form = await post('getScoreFormData', { targetId: assignment });
  assert.equal(form.status, 'success', JSON.stringify(form));
  const saved = await post('submitScoreRecord', { ...submission, templateConfigSignature: form.rule.templateConfigSignature,
    answers: [{ questionIndex: 1, score: 40 }, { questionIndex: 2, score: 30 }] });
  assert.equal(saved.status, 'success', JSON.stringify(saved));
  const [[record]] = await pool.query('SELECT calculation_context_snapshot AS basis FROM score_records WHERE id=? AND org_id=?', [saved.recordId, 'submit-a']);
  const snapshot = typeof record.basis === 'string' ? JSON.parse(record.basis) : record.basis;
  assert.equal(snapshot.version, 8);
  assert.deepEqual(snapshot.clause.targetCriteria, grouped.clauses[0].targetCriteria);
  assert.equal((await scoringTodos(true)).length, 0);
  assert.equal((await post('getScoreFormData', { targetId: assignment })).existingRecord.id, saved.recordId);
  await save(grouped);
  const restore = { ...ruleForm, scopeVersion: 2 };
  const warning = await post('saveRateRule', restore);
  assert.equal(warning.status, 'rescore_required', JSON.stringify(warning));
  await save({ ...restore, confirmRescore: true, rescoreToken: warning.impact.rescoreToken });
  assert.equal(await usage('department', 'audit-department'), beforeRestore + 1);
  assert.equal(await usage('work_group', 'scope-test-group'), 0);
  await pool.query("UPDATE membership_assignments SET work_group_id=NULL WHERE id=? AND org_id='submit-a'", [assignment]);
  await pool.query("DELETE FROM work_groups WHERE id='scope-test-group' AND org_id='submit-a'");
  await revoke(access);
};
