'use strict';

const assert = require('node:assert/strict');

module.exports = async function scoringResultAuthorizationCases({ pool, post, grant, revoke, scoringTodos, ruleForm }) {
  await pool.query("INSERT INTO score_questions(id,template_id,question,min_value,max_value,step_value) VALUES ('result-question','rule-template','专项评分',0,100,1)");
  await pool.query("UPDATE score_activities SET start_date='2020-01-01',end_date='2099-12-31',is_paused=0 WHERE id='rule-activity'");
  const form = await post('getScoreFormData', { targetId: 'audit-assignment' });
  assert.equal(form.status, 'success', JSON.stringify(form));
  const submission = { targetId: 'audit-assignment', activityId: 'rule-activity',
    templateConfigSignature: form.rule.templateConfigSignature, answers: [{ questionIndex: 1, score: 80 }] };
  assert.equal((await scoringTodos(false)).length, 1);
  assert.equal((await scoringTodos(true)).length, 1);
  const blockRead = await grant('禁止指定评分表', ['scoring.participation.read'], [{ kind: 'records', ids: ['audit-assignment'] }], 'deny');
  assert.equal((await post('getScoreFormData', { targetId: 'audit-assignment' })).status, 'forbidden');
  assert.equal((await post('getRateTargets')).targets.length, 0);
  assert.equal((await scoringTodos(false)).length, 0);
  assert.equal((await scoringTodos(true)).length, 0);
  await revoke(blockRead);
  assert.equal((await scoringTodos(false)).length, 1);
  assert.equal((await scoringTodos(true)).length, 1);
  const blockCreate = await grant('禁止新增评分', ['scoring.participation.create'], [{ kind: 'organization' }], 'deny');
  assert.equal((await post('submitScoreRecord', submission)).status, 'forbidden');
  assert.equal((await pool.query("SELECT id FROM score_records WHERE activity_id='rule-activity'"))[0].length, 0);
  assert.equal((await scoringTodos(false)).length, 0);
  assert.equal((await scoringTodos(true)).length, 0);
  await revoke(blockCreate);
  await pool.query(`INSERT INTO membership_assignments(id,membership_id,org_id,assignment_kind,department_id,identity_id)
    VALUES ('todo-second-assignment','audit-member','submit-a','staff','rule-other-department','audit-identity')`);
  assert.equal((await post('getRateTargets')).targets.length, 2);
  const excludeSecond = await grant('第二个岗位不得参与评分', ['scoring.participation.read', 'scoring.participation.create'],
    [{ kind: 'records', ids: ['todo-second-assignment'] }], 'deny');
  assert.equal((await post('getRateTargets')).targets.length, 1);
  assert.equal((await scoringTodos(false)).length, 1);
  assert.equal((await scoringTodos(true)).length, 1);
  const excludeRemaining = await grant('剩余岗位不得参与评分', ['scoring.participation.read', 'scoring.participation.create'],
    [{ kind: 'records', ids: ['audit-assignment'] }], 'deny');
  assert.equal((await post('getRateTargets')).targets.length, 0);
  assert.equal((await scoringTodos(false)).length, 0);
  assert.equal((await scoringTodos(true)).length, 0);
  await revoke(excludeRemaining);
  assert.equal((await post('getRateTargets')).targets.length, 1);
  assert.equal((await scoringTodos(true)).length, 1);
  await revoke(excludeSecond);
  await pool.query("DELETE FROM membership_assignments WHERE id='todo-second-assignment'");
  const personRows = async () => {
    const response = await post('getScoreResults', { activityId: 'rule-activity', dataType: 'targetRecords', targetId: 'audit-assignment' });
    assert.equal(response.status, 'success', JSON.stringify(response));
    return response.targetRecordRows;
  };
  // 尚未提交时只能从被评人的有效范围和明确获授的任务中生成待评名单。
  const pendingResults = await grant('查看被评人结果', ['scoring.results.read']);
  assert.deepEqual(await personRows(), []);
  const pendingTasks = await grant('查看应评任务', ['scoring.tasks.read'], [{ kind: 'records', ids: ['audit-assignment'] }]);
  assert.deepEqual((await personRows()).map(row => [row.scorerId, row.status]), [['audit-assignment', 'pending']]);
  await revoke(pendingResults);
  assert.deepEqual(await personRows(), []);
  await revoke(pendingTasks);
  const saved = await post('submitScoreRecord', submission);
  assert.equal(saved.status, 'success', JSON.stringify(saved));
  const stored = (await pool.query('SELECT * FROM score_records WHERE id=?', [saved.recordId]))[0][0];
  assert(stored);
  assert.equal(Number((await pool.query('SELECT score FROM score_answers WHERE record_id=?', [saved.recordId]))[0][0].score), 80);
  assert.equal((await post('getScoreFormData', { targetId: 'audit-assignment' })).existingRecord.id, saved.recordId);
  assert.equal((await scoringTodos(false)).length, 0);
  assert.equal((await scoringTodos(true)).length, 0);
  const blockUpdate = await grant('禁止修改已有评分', ['scoring.participation.update'], [{ kind: 'organization' }], 'deny');
  assert.equal((await post('submitScoreRecord', { ...submission, answers: [{ questionIndex: 1, score: 20 }] })).status, 'forbidden');
  assert.equal(Number((await pool.query('SELECT score FROM score_answers WHERE record_id=?', [saved.recordId]))[0][0].score), 80);
  await revoke(blockUpdate);
  const request = { activityId: 'rule-activity', dataType: 'overview' };
  assert.equal((await post('getScoreResults', request)).status, 'forbidden');
  const selected = await grant('仅看指定评分', ['scoring.results.read'], [{ kind: 'records', ids: [saved.recordId] }]);
  const overview = await post('getScoreResults', request);
  assert.equal(overview.status, 'success', JSON.stringify(overview));
  assert.equal(overview.overviewRows.length, 1);
  assert.equal(overview.overviewRows[0].finalScore, 80);
  assert.deepEqual((await personRows()).map(row => row.recordId), [saved.recordId]);
  // 结果已经算完、尚未确认时提交独立写入。每次照常查库判权，避免依赖定时或模拟确认结果。
  async function readDuringChanges(changes, expectedHttpStatus, expectedAttempts) {
    const access = require('../../src/modules/scoring/models/resultAuthorization');
    const originalRead = access.read;
    let reads = 0, confirmations = 0;
    try {
      access.read = async (...args) => {
        const current = await originalRead(...args);
        const confirm = current.confirm.bind(current);
        const change = changes[reads++];
        current.confirm = async () => {
          confirmations++;
          if (change) await change();
          return confirm();
        };
        return current;
      };
      const result = await post('getScoreResults', request, undefined, expectedHttpStatus);
      assert.equal(reads, expectedAttempts);
      assert.equal(confirmations, expectedAttempts);
      if (expectedHttpStatus !== 200) {
        assert.deepEqual(Object.keys(result).filter(key => key !== 'message'), ['status']);
        assert(!JSON.stringify(result).includes(saved.recordId));
      }
      return result;
    } finally { access.read = originalRead; }
  }
  let unrelatedGrant;
  const stillAllowed = await readDuringChanges([async () => {
    unrelatedGrant = await grant('变更无关的规则编辑授权', ['scoring.rules.update']);
  }], 200, 2);
  assert.equal(stillAllowed.overviewRows[0].finalScore, 80);
  await revoke(unrelatedGrant);
  let revision = Number(stored.revision_number);
  const changeScore = score => async () => {
    const changed = await post('submitScoreRecord', { ...submission, existingRecordId: saved.recordId,
      existingRecordRevision: revision, answers: [{ questionIndex: 1, score }] });
    assert.equal(changed.status, 'success', JSON.stringify(changed));
    assert.equal(changed.recordId, saved.recordId);
    assert.equal(changed.revisionNumber, revision + 1);
    revision = changed.revisionNumber;
  };
  const refreshed = await readDuringChanges([changeScore(81)], 200, 2);
  assert.equal(refreshed.status, 'success');
  assert.deepEqual(refreshed.overviewRows.map(row => row.finalScore), [81]);
  const busy = await readDuringChanges([changeScore(82), changeScore(80)], 409, 2);
  assert.equal(busy.status, 'results_changed');
  const [persisted] = await pool.query(`SELECT r.revision_number,a.score FROM score_records r
    JOIN score_answers a ON a.record_id=r.id AND a.org_id=r.org_id
    WHERE r.org_id=? AND r.activity_id=? AND r.id=?`, ['submit-a', request.activityId, saved.recordId]);
  assert.deepEqual(persisted.map(row => [Number(row.revision_number), Number(row.score)]),
    [[Number(stored.revision_number) + 3, 80]]);
  assert.equal((await post('getScoreResults', request)).overviewRows[0].finalScore, 80);
  // 只允许导出这条结果，没有任何任务导出权限。评分人任务范围不能改变已经获准查看的总分。
  const selectedExport = await grant('仅导出指定评分', ['scoring.results.export'], [{ kind: 'records', ids: [saved.recordId] }]);
  const readExport = async reportType => {
    const result = await post('exportScoreResults', { ...request, reportType, format: 'excel' });
    assert.equal(result.status, 'success', result.message);
    const book = new (require('exceljs').Workbook)();
    await book.xlsx.load(Buffer.from(result.fileContent, 'base64'));
    assert.equal(book.worksheets.length, 1);
    assert(!JSON.stringify(book.worksheets[0].getSheetValues()).includes('学号'));
    return book.worksheets[0];
  };
  const overviewSheet = await readExport('overview');
  assert.equal(overviewSheet.rowCount, 2);
  assert.equal(overviewSheet.getCell('A2').text, overview.overviewRows[0].name);
  assert.equal(Number(overviewSheet.getCell('E2').text), overview.overviewRows[0].finalScore);
  // 即使另一条没有授权的记录因历史依据不完整被计算器跳过，也不能把剩余可见记录作为最终分展示。
  const addHiddenRecord = () => pool.query(`INSERT INTO score_records(id,activity_id,rule_id,scorer_id,scorer_person_id,scorer_assignment_id,
    scorer_context_snapshot,scorer_subject_key,target_id,target_person_id,target_assignment_id,target_context_snapshot,
    target_subject_key,template_config_signature,calculation_context_snapshot,updated_at,org_id)
    SELECT 'result-hidden-record',activity_id,rule_id,scorer_id,scorer_person_id,scorer_assignment_id,
      scorer_context_snapshot,'assignment:hidden-scorer',target_id,target_person_id,target_assignment_id,target_context_snapshot,
      target_subject_key,template_config_signature,NULL,updated_at,org_id FROM score_records WHERE id=?`, [saved.recordId]);
  const filtered = await readDuringChanges([addHiddenRecord], 200, 2);
  assert.equal(filtered.status, 'success');
  assert.deepEqual(filtered.overviewRows, []);
  assert(!JSON.stringify(filtered).includes('result-hidden-record'));
  assert.equal((await post('getScoreResults', request)).overviewRows.length, 0);
  assert.deepEqual((await personRows()).map(row => row.recordId), [saved.recordId]);
  assert.equal((await post('getScoreResults', { ...request, dataType: 'recordDetail', recordId: 'result-hidden-record' })).status, 'not_found');
  assert.equal((await readExport('overview')).rowCount, 1);
  assert.equal((await readExport('detail')).rowCount, 2);
  await revoke(selectedExport);
  await pool.query("DELETE FROM score_records WHERE id='result-hidden-record'");
  assert.equal((await post('getScoreResults', { ...request, dataType: 'recordDetail', recordId: saved.recordId })).status, 'success');
  assert.equal((await post('exportScoreResults', request)).status, 'forbidden');
  assert.equal((await post('getScorerTaskStatus', request)).scorers.length, 0);
  const tasks = await grant('指定岗位任务查看', ['scoring.tasks.read'], [{ kind: 'records', ids: ['audit-assignment'] }]);
  const taskStatus = await post('getScorerTaskStatus', { ...request, scorerKey: 'audit-assignment' });
  assert.equal(taskStatus.status, 'success', JSON.stringify(taskStatus));
  assert.equal(taskStatus.scorers.length, 1);
  assert.equal(taskStatus.scorers[0].submittedCount, 1);
  const taskDetails = async () => {
    const result = await post('getScoreResults', { ...request, dataType: 'scorerTargets', scorerKey: 'audit-assignment' });
    assert.equal(result.status, 'success', JSON.stringify(result));
    assert.deepEqual(result.scorerTargetRows.map(row => [row.targetId, row.status, row.recordId]),
      [['audit-assignment', 'submitted', saved.recordId]]);
  };
  await taskDetails();
  await revoke(selected);
  await taskDetails();
  assert.deepEqual(await personRows(), []);
  assert.equal((await post('getScoreResults', request)).overviewRows.length, 0);
  assert.equal((await post('getScoreResults', { ...request, dataType: 'recordDetail', recordId: saved.recordId })).status, 'not_found');
  assert.equal((await post('getScorerTaskStatus', { ...request, scorerKey: 'audit-assignment' })).scorers[0].submittedCount, 1);
  const exportedTasks = await grant('指定岗位任务导出', ['scoring.tasks.export'], [{ kind: 'records', ids: ['audit-assignment'] }]);
  const exported = await post('exportScoreResults', { ...request, reportType: 'completion' });
  assert.equal(exported.status, 'success', JSON.stringify(exported));
  const workbook = new (require('exceljs').Workbook)();
  await workbook.xlsx.load(Buffer.from(exported.fileContent, 'base64'));
  assert.equal(workbook.worksheets[0].rowCount, 2);
  assert(!JSON.stringify(workbook.worksheets[0].getSheetValues()).includes('学号'));
  await revoke(exportedTasks);
  await revoke(tasks);
  assert.equal((await post('getScorerTaskStatus', request)).status, 'forbidden');
  const racingGrant = await grant('响应前撤回结果授权', ['scoring.results.read']);
  const forbidden = await readDuringChanges([() => revoke(racingGrant)], 403, 1);
  assert.equal(forbidden.status, 'forbidden');
  const update = await grant('调整评分规则与模板', ['scoring.rules.update', 'scoring.templates.update', 'scoring.results.read', 'scoring.results.export']);
  const withWeight = { ...ruleForm, clauses: [{ ...ruleForm.clauses[0],
    templateConfigs: [{ ...ruleForm.clauses[0].templateConfigs[0], weight: '2.5' }] }] };
  const weighted = await post('saveRateRule', withWeight);
  assert.equal(weighted.status, 'success', JSON.stringify(weighted));
  assert.equal(weighted.invalidatedRecordCount, 0);
  assert.equal((await post('getScoreResults', request)).overviewRows[0].finalScore, 200);
  const summary = require('../../src/modules/scoring/services/publicationSummary');
  const published = await pool.withTransaction(connection => summary.calculate(connection, 'rule-activity', 'submit-a'));
  assert.equal(new Map(published.scores).get('audit-assignment').finalScore, 200);
  const template = { id: 'rule-template', name: '改名保留评分', description: '',
    questions: [{ question: '专项评分', weight: 1, minValue: 0, maxValue: 100, startValue: 0, stepValue: 1 }] };
  const renamed = await post('saveScoreTemplate', template);
  assert.equal(renamed.status, 'success', JSON.stringify(renamed));
  assert.equal(renamed.invalidatedRecordCount, 0);
  template.questions[0].question = '改题后重新评分';
  template.questions[0].allowUnknown = true;
  template.questions.push({ ...template.questions[0], question: '有效零分' });
  const preview = await post('saveScoreTemplate', template);
  assert.equal(preview.status, 'rescore_required', JSON.stringify(preview));
  const { rescoreToken, ...counts } = preview.impact;
  assert.deepEqual(counts, { ruleCount: 1, recordCount: 1, scorerCount: 1, targetCount: 1 });
  const confirmation = { ...template, confirmRescore: true, rescoreToken };
  const revised = await post('submitScoreRecord', { ...submission, existingRecordId: saved.recordId,
    answers: [{ questionIndex: 1, score: 90 }] });
  assert.equal(revised.status, 'success', JSON.stringify(revised));
  const renewed = await post('saveScoreTemplate', confirmation);
  assert.equal(renewed.status, 'rescore_required');
  assert.notEqual(renewed.impact.rescoreToken, rescoreToken);
  assert.equal(Number((await pool.query('SELECT score FROM score_answers WHERE record_id=?', [saved.recordId]))[0][0].score), 90);
  assert.equal((await pool.query('SELECT question FROM score_questions WHERE template_id=?', [template.id]))[0][0].question, '专项评分');
  const questions = require('../../src/modules/scoring/models/scoreQuestion');
  const originalCreate = questions.create;
  try {
    questions.create = async () => { throw new Error('模拟改题最后写入失败'); };
    const failed = await post('saveScoreTemplate', { ...confirmation, rescoreToken: renewed.impact.rescoreToken });
    assert.equal(failed.status, 'error');
    assert.equal(Number((await pool.query('SELECT score FROM score_answers WHERE record_id=?', [saved.recordId]))[0][0].score), 90);
    assert.equal((await pool.query('SELECT question FROM score_questions WHERE template_id=?', [template.id]))[0][0].question, '专项评分');
  } finally { questions.create = originalCreate; }
  const edited = await post('saveScoreTemplate', { ...confirmation, rescoreToken: renewed.impact.rescoreToken });
  assert.equal(edited.invalidatedRecordCount, 1, JSON.stringify(edited));
  assert.equal((await pool.query('SELECT id FROM score_answers WHERE record_id=?', [saved.recordId]))[0].length, 0);
  assert.equal((await scoringTodos(true)).length, 1);
  assert.equal((await post('submitScoreRecord', { ...submission, existingRecordId: saved.recordId })).status, 'score_revision_conflict');
  assert.equal((await post('submitScoreRecord', submission)).status, 'template_mismatch');
  const fresh = await post('getScoreFormData', { targetId: 'audit-assignment' });
  assert.equal(Boolean(fresh.existingRecord), false);
  const regraded = await post('submitScoreRecord', { ...submission, templateConfigSignature: fresh.rule.templateConfigSignature,
    answers: [{ questionIndex: 1, score: 0, isUnknown: true }, { questionIndex: 2, score: 0, isUnknown: false }] });
  assert.equal(regraded.status, 'success', JSON.stringify(regraded));
  const details = await post('exportScoreResults', { activityId: 'rule-activity', reportType: 'detail', format: 'excel' });
  assert.equal(details.status, 'success', JSON.stringify(details));
  const detailBook = new (require('exceljs').Workbook)();
  await detailBook.xlsx.load(Buffer.from(details.fileContent, 'base64'));
  const sheet = detailBook.worksheets[0];
  const header = sheet.getRow(1).values;
  assert.equal(header.includes('学号'), false);
  const column = header.indexOf(require('../../src/locales/zh-CN/generated/modules/scoring/routes/results').copy_011a01321b);
  assert(column > 0);
  assert.equal(sheet.getRow(2).getCell(column).value ?? '', '');
  assert.equal(sheet.getRow(3).getCell(column).value, '0');
  await pool.query("INSERT INTO score_question_templates(id,name,org_id) VALUES ('other-template','换用模板','submit-a')");
  const replaced = { ...ruleForm, clauses: [{ ...ruleForm.clauses[0],
    templateConfigs: [{ ...ruleForm.clauses[0].templateConfigs[0], templateId: 'other-template' }] }] };
  const warning = await post('saveRateRule', replaced);
  assert.equal(warning.status, 'rescore_required', JSON.stringify(warning));
  assert.equal(warning.impact.recordCount, 1);
  const batch = { rules: [replaced] };
  const batchWarning = await post('batchSaveRateRules', batch);
  assert.equal(batchWarning.status, 'rescore_required');
  assert.equal(batchWarning.impact.recordCount, 1);
  const confirmed = await post('saveRateRule', { ...replaced, confirmRescore: true, rescoreToken: warning.impact.rescoreToken });
  assert.equal(confirmed.invalidatedRecordCount, 1, JSON.stringify(confirmed));
  assert.equal((await pool.query('SELECT id FROM score_records WHERE id=?', [regraded.recordId]))[0].length, 0);
  assert.equal((await post('saveRateRule', ruleForm)).status, 'success');
  await pool.query("DELETE FROM score_question_templates WHERE id='other-template'");
  await require('./scoringParticipantScopeCases')({ pool, post, ruleForm, scoringTodos, submission, grant, revoke });
  await revoke(update);
  console.log('评分结果与任务：真实HTTP评分保存回读、指定记录结果、独立任务范围、Excel及撤权通过');
};
