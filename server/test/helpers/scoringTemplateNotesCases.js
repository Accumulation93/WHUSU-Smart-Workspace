'use strict';

const assert = require('node:assert/strict');
const { computeValidScoreMap } = require('../../src/modules/scoring/utils/scoreCalc');

// 复用 scoringRuleAuthorizationCases 的临时库、真实 HTTP 路由及 audit-assignment 登录岗位。
module.exports = async function scoringTemplateNotesCases({ pool, post, grant, revoke, reference }) {
  const orgId = reference.organizationId;
  const permissions = [];
  let activityId, templateId;
  const success = async (route, body) => {
    const result = await post(route, body);
    assert.equal(result.status, 'success', route + ' ' + JSON.stringify(result));
    return result;
  };
  const form = targetId => success('getScoreFormData', { activityId, targetId });
  const submit = (targetId, loaded, scores) => success('submitScoreRecord', {
    activityId, targetId, templateConfigSignature: loaded.rule.templateConfigSignature,
    answers: scores.map((score, index) => ({ questionIndex: index + 1, score }))
  });
  const readStored = async () => {
    const [questions] = await pool.query(`SELECT q.* FROM score_questions q
      JOIN score_question_templates t ON t.id=q.template_id
      WHERE t.org_id=? AND t.id=? ORDER BY q.sort_order`, [orgId, templateId]);
    const [records] = await pool.query('SELECT * FROM score_records WHERE org_id=? AND activity_id=? ORDER BY id',
      [orgId, activityId]);
    const [answers] = await pool.query(`SELECT a.* FROM score_answers a
      JOIN score_records r ON r.id=a.record_id AND r.org_id=a.org_id
      WHERE r.org_id=? AND r.activity_id=? ORDER BY a.record_id,a.question_index`, [orgId, activityId]);
    return { questions, records, answers };
  };
  const readTemplate = async () => {
    const { list } = await success('listScoreTemplates', {});
    const template = list.find(row => row.id === templateId);
    assert.ok(template);
    return template;
  };
  const saveNotes = async (edited, previous) => {
    const saved = await success('saveScoreTemplate', edited);
    assert.equal(saved.id, templateId);
    assert.equal(saved.invalidatedRecordCount, 0);
    const current = await readTemplate();
    assert.equal(current.description, edited.description);
    assert.deepEqual(current.questions.map(q => q.scoreLabel), edited.questions.map(q => q.scoreLabel));
    // 题目只可变动说明。原有题号、记录、修订号、提交快照、答案和答案主键全部保持原值。
    assert.deepEqual(await readStored(), {
      ...previous,
      questions: previous.questions.map((q, i) => ({ ...q, score_label: edited.questions[i].scoreLabel }))
    });
  };

  try {
    permissions.push(await grant('维护评分说明测试活动', [
      'scoring.activities.create', 'scoring.activities.read', 'scoring.rules.create', 'scoring.rules.read',
      'scoring.templates.create', 'scoring.templates.read', 'scoring.results.read'
    ]));
    const name = '仅修改说明的评分回归';
    await success('saveScoreActivity', { name, targetKind: 'object', objects: [{ name: '对象甲' }, { name: '对象乙' }],
      visibility: { mode: 'specified', assignmentIds: ['audit-assignment'] } });
    const [[activity]] = await pool.query('SELECT id FROM score_activities WHERE org_id=? AND name=?', [orgId, name]);
    activityId = activity.id;
    const [objects] = await pool.query('SELECT id FROM score_activity_objects WHERE org_id=? AND activity_id=? ORDER BY sort_order',
      [orgId, activityId]);
    assert.equal(objects.length, 2);
    const [first, second] = objects.map(row => row.id);
    const created = await success('saveScoreTemplate', {
      name, description: '初始说明', questions: [
        { question: '完成情况', scoreLabel: '原有档位说明', weight: 1, allowUnknown: false,
          minValue: 0, startValue: 0, maxValue: 100, stepValue: 1, scoreOptions: [0, 40, 80, 100] },
        { question: '材料质量', scoreLabel: '原有材料说明', weight: 1, allowUnknown: false,
          minValue: 0, startValue: 0, maxValue: 10, stepValue: 1, scoreOptions: [] }
      ]
    });
    templateId = created.id;
    await success('saveRateRule', {
      activityId, scorerSelection: 'assignments', scorerAssignmentIds: ['audit-assignment'], allowSelfAssessment: true,
      clauses: [{ scopeType: 'all_objects', requireAllComplete: true,
        templateConfigs: [{ templateId, weight: 1, sortOrder: 1, calculationMethod: 'weighted_average' }] }]
    });
    const saved = await submit(first, await form(first), [40, 6]);
    const before = await readStored();
    assert.equal(before.questions.length, 2);
    assert.deepEqual(before.records.map(row => row.id), [saved.recordId]);
    assert.deepEqual(before.answers.map(row => Number(row.score)), [40, 6]);
    const pending = await computeValidScoreMap(activityId, orgId, { connection: pool });
    assert.equal(pending.diagnostics.reasons.required_targets_incomplete, 1);
    assert.equal(pending.finalScoreMap.get(first)?.finalScore ?? null, null);

    const { questions, description } = await readTemplate();
    const revised = { id: templateId, name, description: '修订模板说明', questions };
    const labels = ['先核对记录。\n再选择相应档位。', ''];
    const edited = { ...revised, questions: questions.map((q, i) => ({ ...q, scoreLabel: labels[i] })) };
    permissions.push(await grant('只允许更新另一份模板', ['scoring.templates.update'], [{ kind: 'records', ids: ['rule-template'] }]));
    assert.equal((await post('saveScoreTemplate', edited)).status, 'forbidden');
    assert.equal((await readTemplate()).description, description);
    assert.deepEqual(await readStored(), before);
    permissions.push(await grant('更新指定评分说明', ['scoring.templates.update'], [{ kind: 'records', ids: [templateId] }]));
    await saveNotes(revised, before);
    await saveNotes(edited, before);

    const old = await form(first);
    assert.equal(old.existingRecord.id, saved.recordId);
    assert.equal(old.templateBundle.degraded, false);
    assert.deepEqual(old.templateBundle.questions.map(q => Number(q.score)), [40, 6]);
    const fresh = await form(second);
    assert.equal(fresh.existingRecord, null);
    assert.equal(fresh.templateBundle.templates[0].description, edited.description);
    assert.deepEqual(fresh.templateBundle.questions.map(q => q.scoreLabel), labels);
    const next = await submit(second, fresh, [80, 9]);
    assert.notEqual(next.recordId, saved.recordId);
    const overview = await success('getScoreResults', { activityId, dataType: 'overview' });
    assert.equal(overview.stats.recordCount, 2);
    assert.deepEqual(new Map(overview.overviewRows.map(row => [row.id, row.finalScore])), new Map([[first, 46], [second, 89]]),
      '改说明前后的记录应共同满足全部对象评完的要求');

    const complete = await readStored();
    const changedOptions = { ...edited.questions[0], scoreOptions: [0, 50, 80, 100] };
    const warning = await post('saveScoreTemplate', { ...edited, questions: [changedOptions, edited.questions[1]] });
    assert.equal(warning.status, 'rescore_required');
    assert.equal(warning.impact.recordCount, 2);
    assert.equal(warning.impact.targetCount, 2);
    assert.ok(warning.impact.rescoreToken);
    assert.deepEqual(await readStored(), complete, '未确认重评前不得改写题目或删除评分');
    console.log('评分说明真实 HTTP 回归通过。说明更新后题目和旧答卷不变，两份答卷合计有效，越权及变更计分选项均被拦截。');
  } finally {
    if (activityId) {
      await pool.query('DELETE FROM score_activity_objects WHERE org_id=? AND activity_id=?', [orgId, activityId]);
      await pool.query('DELETE FROM score_activities WHERE org_id=? AND id=?', [orgId, activityId]);
    }
    if (templateId) await pool.query('DELETE FROM score_question_templates WHERE org_id=? AND id=?', [orgId, templateId]);
    for (const permission of permissions.reverse()) await revoke(permission);
  }
};
