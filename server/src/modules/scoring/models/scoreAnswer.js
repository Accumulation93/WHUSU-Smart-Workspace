const pool = require('../../../config/db');
const { getCurrentOrgId } = require('../../../utils/orgContext');

async function getByRecordId(recordId) {
  const orgId = await getCurrentOrgId();
  const [rows] = await pool.query(
    'SELECT * FROM score_answers WHERE record_id = ? AND org_id = ? ORDER BY question_index',
    [recordId, orgId]
  );
  return rows;
}

async function getByRecordIds(recordIds) {
  if (!recordIds.length) return [];
  const orgId = await getCurrentOrgId();
  const placeholders = recordIds.map(() => '?').join(',');
  const [rows] = await pool.query(
    `SELECT * FROM score_answers WHERE record_id IN (${placeholders}) AND org_id = ? ORDER BY record_id, question_index`,
    [...recordIds, orgId]
  );
  return rows;
}

async function getCalculationScores(recordIds, orgId, connection = pool) {
  if (!recordIds.length) return [];
  const [rows] = await connection.query(
    `SELECT record_id, question_index, score, is_unknown FROM score_answers
      WHERE record_id IN (${recordIds.map(() => '?').join(',')}) AND org_id = ?`,
    [...recordIds, orgId]
  );
  return rows;
}

async function create(id, recordId, questionIndex, score, isUnknown = false) {
  const orgId = await getCurrentOrgId();
  await pool.query(
    `INSERT INTO score_answers
       (id, record_id, question_index, score, is_unknown, org_id)
     VALUES (?, ?, ?, ?, ?, ?)`,
    [id, recordId, questionIndex, score, isUnknown ? 1 : 0, orgId]
  );
}

async function removeByRecordId(recordId) {
  const orgId = await getCurrentOrgId();
  await pool.query('DELETE FROM score_answers WHERE record_id = ? AND org_id = ?', [recordId, orgId]);
}

async function createMany(answers, connection = pool, organizationId) {
  if (!answers.length) return;
  const orgId = organizationId || await getCurrentOrgId();
  const placeholders = answers.map(() => '(?, ?, ?, ?, ?, ?)').join(', ');
  const values = answers.flatMap(a => [
    a.id, a.recordId, a.questionIndex, a.score,
    (a.isUnknown || a.is_unknown) ? 1 : 0, orgId
  ]);
  await connection.query(
    `INSERT INTO score_answers
       (id, record_id, question_index, score, is_unknown, org_id)
     VALUES ${placeholders}`,
    values
  );
}

module.exports = { getByRecordId, getByRecordIds, getCalculationScores, create, createMany, removeByRecordId };
