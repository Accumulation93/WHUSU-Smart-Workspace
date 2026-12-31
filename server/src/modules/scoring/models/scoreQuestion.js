const assert = require('node:assert/strict');
const pool = require('../../../config/db');

async function getByTemplateId(templateId, connection = pool) {
  const [rows] = await connection.query(
    'SELECT * FROM score_questions WHERE template_id = ? ORDER BY sort_order',
    [templateId]
  );
  return rows;
}

async function getByTemplateIds(orgId, templateIds, connection = pool) {
  if (!templateIds.length) return [];
  const [rows] = await connection.query(
    `SELECT q.* FROM score_questions q
       JOIN score_question_templates t ON t.id = q.template_id
      WHERE t.org_id = ? AND t.id IN (?)
      ORDER BY q.template_id, q.sort_order`,
    [orgId, templateIds]
  );
  return rows;
}

// 只统计本组织模板中支持“不了解”的题，不读取题文或其他人的作答。
async function countEligibleByTemplate(orgId, templateIds, connection = pool) {
  if (!templateIds.length) return new Map();
  const [rows] = await connection.query(
    `SELECT t.id, SUM(q.allow_unknown = 1) AS eligible
       FROM score_question_templates t
       JOIN score_questions q ON q.template_id = t.id
      WHERE t.org_id = ? AND t.id IN (?)
      GROUP BY t.id`,
    [orgId, templateIds]
  );
  return new Map(rows.map(row => [row.id, Number(row.eligible || 0)]));
}

// 首次提交与模板保存使用相同的模板锁。锁内读当前题号，避免旧题在确认作废后插入。
async function matchesLockedTemplates(connection, orgId, templatesById) {
  const ids = [...templatesById.keys()].sort();
  if (!ids.length) return false;
  const [templates] = await connection.query(
    'SELECT id FROM score_question_templates WHERE org_id = ? AND id IN (?) ORDER BY id FOR SHARE',
    [orgId, ids]
  );
  if (templates.length !== ids.length) return false;
  const [rows] = await connection.query(
    'SELECT template_id, id FROM score_questions WHERE template_id IN (?) ORDER BY template_id, sort_order FOR SHARE',
    [ids]
  );
  const offsets = new Map();
  for (const row of rows) {
    const offset = offsets.get(row.template_id) || 0;
    if (templatesById.get(row.template_id)?.questions[offset]?.id !== row.id) return false;
    offsets.set(row.template_id, offset + 1);
  }
  return ids.every(id => offsets.get(id) === templatesById.get(id).questions.length);
}

async function create(id, templateId, sortOrder, data, connection = pool) {
  const { question, weight, allowUnknown, scoreLabel, minValue, startValue, maxValue, stepValue, scoreOptions } = data;
  await connection.query(
    `INSERT INTO score_questions
       (id, template_id, sort_order, question, weight, allow_unknown, score_label, min_value, start_value, max_value, step_value, score_options_json)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [id, templateId, sortOrder, question || '', weight != null ? weight : 1,
     allowUnknown === true || Number(allowUnknown) === 1 ? 1 : 0, scoreLabel || '',
     minValue != null ? minValue : 0, startValue != null ? startValue : 0,
     maxValue != null ? maxValue : 5, stepValue != null ? stepValue : 1,
     Array.isArray(scoreOptions) && scoreOptions.length ? JSON.stringify(scoreOptions) : null]
  );
}

// 调用方已在当前事务锁定模板。仅原位改说明，保留题号、顺序和已交答卷的关联。
async function updateScoreLabels(connection, orgId, templateId, changes) {
  if (!changes.length) return;
  const clauses = changes.map(() => 'WHEN ? THEN ?').join(' ');
  const [result] = await connection.query(
    `UPDATE score_questions q
       JOIN score_question_templates t ON t.id = q.template_id
        SET q.score_label = CASE q.id ${clauses} ELSE q.score_label END
      WHERE t.org_id = ? AND t.id = ? AND q.id IN (?)`,
    [...changes.flatMap(item => [item.id, item.scoreLabel]), orgId, templateId, changes.map(item => item.id)]
  );
  // 所有题目已在事务内锁定。写入行数不符时必须回滚，避免留下部分说明。
  assert.equal(result.affectedRows, changes.length);
}

async function removeByTemplateId(templateId, connection = pool) {
  await connection.query('DELETE FROM score_questions WHERE template_id = ?', [templateId]);
}

module.exports = { countEligibleByTemplate, matchesLockedTemplates, getByTemplateId, getByTemplateIds, create, updateScoreLabels, removeByTemplateId };
