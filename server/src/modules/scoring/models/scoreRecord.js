const localeCopy = require('../../../locales/zh-CN/generated/modules/scoring/models/scoreRecord');
const { format: localeFormat } = require('../../../locales/runtime');
const pool = require('../../../config/db');
const { getCurrentOrgId } = require('../../../utils/orgContext');
const CONDITION_COLUMNS = Object.freeze({
  activityId: 'activity_id',
  ruleId: 'rule_id',
  scorerId: 'scorer_id',
  targetId: 'target_id'
});

async function getByActivity(activityId, recordIds) {
  if (recordIds && !recordIds.length) return [];
  const orgId = await getCurrentOrgId();
  // 不再 ORDER BY：结果集会带计分 JSON 快照，排序会在 MySQL 侧对大字段做 filesort，
  // 超过会话 15 秒语句上限就会被中断（线上表现为“评分记录加载失败”）。
  // 需要在页面上按提交时间排序的调用方，在拿到行之后自行按 submitted_at 排序。
  const [rows] = await pool.query(
    `SELECT id, submitted_at, template_config_signature, calculation_context_snapshot
       FROM score_records WHERE activity_id = ? AND org_id = ?${recordIds ? ' AND id IN (?)' : ''}`,
    recordIds ? [activityId, orgId, recordIds] : [activityId, orgId]
  );
  return rows;
}

// 人员任务只按历史任职核销；对象任务还要用已校验的计分快照识别目标。
async function getTaskRecords(activityId, objectActivity) {
  const orgId = await getCurrentOrgId();
  const columns = objectActivity ? 'id, template_config_signature, calculation_context_snapshot'
    : 'scorer_assignment_id, scorer_subject_key, target_assignment_id, target_subject_key';
  const [rows] = await pool.query(
    `SELECT ${columns} FROM score_records WHERE activity_id = ? AND org_id = ?`,
    [activityId, orgId]
  );
  return rows;
}

async function getById(id) {
  const orgId = await getCurrentOrgId();
  const [rows] = await pool.query(
    `SELECT id, activity_id, submitted_at, template_config_signature, calculation_context_snapshot
       FROM score_records WHERE id = ? AND org_id = ?`,
    [id, orgId]
  );
  return rows[0] || null;
}

// 重放成功响应时只锁定原记录，防止重放事务结束前又被作废。
async function lockReplayRecordId(connection, orgId, activityId, recordId) {
  const [rows] = await connection.query(
    'SELECT id FROM score_records WHERE org_id = ? AND activity_id = ? AND id = ? FOR SHARE',
    [orgId, activityId, recordId]
  );
  return rows[0]?.id;
}

async function getByScorerTarget(scorerId, targetId, activityId) {
  const orgId = await getCurrentOrgId();
  const [rows] = await pool.query(
    'SELECT * FROM score_records WHERE scorer_id = ? AND target_id = ? AND activity_id = ? AND org_id = ? ORDER BY submitted_at DESC',
    [scorerId, targetId, activityId, orgId]
  );
  return rows;
}

async function getByScorer(scorerId, activityId) {
  const orgId = await getCurrentOrgId();
  let sql = 'SELECT * FROM score_records WHERE scorer_id = ? AND org_id = ?';
  const params = [scorerId, orgId];
  if (activityId) { sql += ' AND activity_id = ?'; params.push(activityId); }
  const [rows] = await pool.query(sql + ' ORDER BY submitted_at DESC', params);
  return rows;
}

async function getByScorerSubjects(scorerSubjectKeys, activityId) {
  const orgId = await getCurrentOrgId();
  const keys = [...new Set((scorerSubjectKeys || []).map((key) => String(key || '').trim()).filter(Boolean))];
  if (!keys.length) return [];
  const rows = [];
  for (let offset = 0; offset < keys.length; offset += 200) {
    const batch = keys.slice(offset, offset + 200);
    const [part] = await pool.query(
      `SELECT id, scorer_subject_key, template_config_signature, calculation_context_snapshot
         FROM score_records
        WHERE org_id = ? AND activity_id = ?
          AND scorer_subject_key IN (${batch.map(() => '?').join(',')})`,
      [orgId, activityId, ...batch]
    );
    rows.push(...part);
  }
  return rows;
}

// 权限检查和明细读取匹配相同的记录。三个入口分别走索引，只对主键去重，
// 再按命中的主键读取快照，避免跨列 OR 为单人请求扫描整场活动。
async function selectTargetRows(connection, orgId, activityId, targetId, fields) {
  const key = String(targetId || '').trim();
  if (!orgId || !activityId || !key) return [];
  const args = [orgId, activityId, key];
  const [rows] = await connection.query(
    `SELECT ${fields}
       FROM (
         SELECT id FROM score_records WHERE org_id = ? AND activity_id = ? AND target_assignment_id = ?
         UNION DISTINCT
         SELECT id FROM score_records WHERE org_id = ? AND activity_id = ? AND target_id = ?
         UNION DISTINCT
         SELECT id FROM score_records WHERE org_id = ? AND activity_id = ? AND target_person_id = ?
       ) matched
       STRAIGHT_JOIN score_records sr ON sr.id = matched.id
      WHERE sr.org_id = ? AND sr.activity_id = ?`,
    [...args, ...args, ...args, orgId, activityId]
  );
  return rows;
}

async function getByTarget(activityId, targetId) {
  return selectTargetRows(pool, await getCurrentOrgId(), activityId, targetId,
    'sr.id, sr.submitted_at, sr.template_config_signature, sr.calculation_context_snapshot');
}

async function getTargetAuthorizationRecords(connection, orgId, activityId, targetId) {
  return selectTargetRows(connection, orgId, activityId, targetId,
    'sr.id, sr.revision_number, sr.target_assignment_id, sr.target_person_id, sr.target_context_snapshot');
}

async function getByScorerParticipant(participant, activityId) {
  const orgId = await getCurrentOrgId();
  const assignmentId = String(participant && (participant.assignment_id || participant.assignmentId || participant.id) || '');
  const legacyHrId = String(participant && (participant.legacy_hr_id || participant.legacyHrId) || '');
  if (!assignmentId) return getByScorer(legacyHrId, activityId);
  const [rows] = await pool.query(
    `SELECT * FROM score_records
      WHERE org_id = ? AND activity_id = ?
        AND (scorer_assignment_id = ? OR scorer_subject_key = ?)
      ORDER BY submitted_at DESC`,
    [orgId, activityId, assignmentId, 'assignment:' + assignmentId]
  );
  return rows;
}

// 待办仅使用不可变岗位关联，不读取大体积答案和计算快照。
async function getCompletionTargets(participant, activityId, includeHistory = false) {
  const orgId = await getCurrentOrgId();
  const assignmentId = String(participant && (participant.assignment_id || participant.assignmentId || participant.id) || '');
  if (!assignmentId) return [];
  if (includeHistory) {
    const [rows] = await pool.query(
      `SELECT id, target_id, target_person_id, target_assignment_id, target_subject_key, target_context_snapshot
         FROM score_records
        WHERE org_id = ? AND activity_id = ? AND scorer_assignment_id = ?
        UNION ALL
       SELECT id, target_id, target_person_id, target_assignment_id, target_subject_key, target_context_snapshot
         FROM score_records
        WHERE org_id = ? AND activity_id = ? AND scorer_subject_key = ?
          AND NOT (scorer_assignment_id <=> ?)`,
      [orgId, activityId, assignmentId, orgId, activityId, 'assignment:' + assignmentId, assignmentId]
    );
    return rows;
  }
  const [rows] = await pool.query(
    `SELECT target_assignment_id, target_subject_key FROM score_records
      WHERE org_id = ? AND activity_id = ? AND scorer_assignment_id = ?
     UNION
     SELECT target_assignment_id, target_subject_key FROM score_records
      WHERE org_id = ? AND activity_id = ? AND scorer_subject_key = ?`,
    [orgId, activityId, assignmentId, orgId, activityId, 'assignment:' + assignmentId]
  );
  return rows;
}

// 群发和单人待办采用相同的两种任职关联。按收件任职和目标共同去重，兼任不能合并。
async function getBatchCompletionTargets(activityId, assignmentIds) {
  const byAssignment = new Map();
  if (!assignmentIds.length) return byAssignment;
  const orgId = await getCurrentOrgId();
  const subjectKeys = assignmentIds.map(id => 'assignment:' + id);
  // 先在两个索引内限定本批评分人，合并后才取规范任职编号。
  // 把 CONCAT 放在任职表的关联条件上，优化器可能为每个任职扫描整场记录。
  const [rows] = await pool.query(
    `SELECT ma.id AS recipient_assignment_id, matched.target_assignment_id, matched.target_subject_key
       FROM (
         SELECT sr.scorer_assignment_id AS assignment_id, sr.target_assignment_id, sr.target_subject_key
           FROM score_records sr
          WHERE sr.org_id = ? AND sr.activity_id = ? AND sr.scorer_assignment_id IN (?)
         UNION
         SELECT SUBSTRING(sr.scorer_subject_key, CHAR_LENGTH('assignment:') + 1), sr.target_assignment_id, sr.target_subject_key
           FROM score_records sr
          WHERE sr.org_id = ? AND sr.activity_id = ? AND sr.scorer_subject_key IN (?)
       ) matched
       JOIN membership_assignments ma ON ma.id = matched.assignment_id AND ma.org_id = ?`,
    [orgId, activityId, assignmentIds, orgId, activityId, subjectKeys, orgId]
  );
  for (const row of rows) {
    const id = row.recipient_assignment_id;
    if (!byAssignment.has(id)) byAssignment.set(id, []);
    byAssignment.get(id).push(row);
  }
  return byAssignment;
}

async function getCalculationBatch(activityId, orgId, cursor, limit, { connection = pool, includeTargetContext = false } = {}) {
  const targetColumns = includeTargetContext ? ', target_id, target_person_id, target_assignment_id, target_context_snapshot' : '';
  const boundary = cursor ? 'AND (submitted_at > ? OR (submitted_at = ? AND id > ?))' : '';
  const params = cursor ? [activityId, orgId, cursor.submitted_at, cursor.submitted_at, cursor.id, limit] : [activityId, orgId, limit];
  const [rows] = await connection.query(
    `SELECT id, submitted_at, template_config_signature, calculation_context_snapshot${targetColumns}
       FROM score_records
      WHERE activity_id = ? AND org_id = ? ${boundary}
      ORDER BY submitted_at, id LIMIT ?`,
    params
  );
  return rows;
}

async function getScorerActivityCalculationBatch(activityId, orgId, scorerSubjectKey, cursor, limit, { connection = pool } = {}) {
  const boundary = cursor ? 'AND (submitted_at > ? OR (submitted_at = ? AND id > ?))' : '';
  const params = cursor
    ? [activityId, orgId, scorerSubjectKey, cursor.submitted_at, cursor.submitted_at, cursor.id, limit]
    : [activityId, orgId, scorerSubjectKey, limit];
  const [rows] = await connection.query(
    `SELECT id, submitted_at, template_config_signature, calculation_context_snapshot
       FROM score_records
      WHERE activity_id = ? AND org_id = ? AND scorer_subject_key = ? ${boundary}
      ORDER BY submitted_at, id LIMIT ?`,
    params
  );
  return rows;
}

async function getByParticipantPair(scorer, target, activityId) {
  const orgId = await getCurrentOrgId();
  const scorerAssignmentId = String(scorer && (scorer.assignment_id || scorer.assignmentId || scorer.id) || '');
  const targetAssignmentId = String(target && (target.assignment_id || target.assignmentId || target.id) || '');
  const scorerLegacyHrId = String(scorer && (scorer.legacy_hr_id || scorer.legacyHrId) || '');
  const targetLegacyHrId = String(target && (target.legacy_hr_id || target.legacyHrId) || '');
  if (!scorerAssignmentId || !targetAssignmentId) {
    return getByScorerTarget(scorerLegacyHrId, targetLegacyHrId, activityId);
  }
  const scorerSubjectKey = 'assignment:' + scorerAssignmentId;
  const targetSubjectKey = target && target.targetKind === 'object' ? 'object:' + (target.objectId || target.id) : 'assignment:' + targetAssignmentId;
  // 先用两种岗位键定位小集合，再读取大字段。跨列 OR 直接查询宽行会扫描并排序整批快照。
  const [rows] = await pool.query(
    `SELECT sr.* FROM score_records sr
      JOIN (
        SELECT id FROM score_records
         WHERE org_id = ? AND activity_id = ? AND scorer_assignment_id = ?
           AND (target_assignment_id = ? OR target_subject_key = ?)
        UNION DISTINCT
        SELECT id FROM score_records
         WHERE org_id = ? AND activity_id = ? AND scorer_subject_key = ?
           AND (target_assignment_id = ? OR target_subject_key = ?)
      ) matched ON matched.id = sr.id
      WHERE sr.org_id = ? ORDER BY sr.submitted_at DESC`,
    [
      orgId, activityId, scorerAssignmentId, targetAssignmentId, targetSubjectKey,
      orgId, activityId, scorerSubjectKey, targetAssignmentId, targetSubjectKey,
      orgId
    ]
  );
  return rows;
}

async function query(conditions = {}) {
  const orgId = await getCurrentOrgId();
  let sql = 'SELECT * FROM score_records WHERE 1=1 AND org_id = ?';
  const params = [orgId];
  for (const [key, value] of Object.entries(conditions)) {
    if (value !== undefined && value !== null) {
      const dbKey = CONDITION_COLUMNS[key];
      if (!dbKey) throw new Error(localeFormat(localeCopy.copy_8102ba41f6, [key]));
      sql += ` AND ${dbKey} = ?`;
      params.push(value);
    }
  }
  const [rows] = await pool.query(sql + ' ORDER BY submitted_at DESC', params);
  return rows;
}

module.exports = {
  getByActivity,
  getTaskRecords,
  getCalculationBatch,
  getScorerActivityCalculationBatch,
  getById,
  lockReplayRecordId,
  getByTarget,
  getTargetAuthorizationRecords,
  getByScorerSubjects,
  getByScorerParticipant,
  getCompletionTargets,
  getBatchCompletionTargets,
  getByParticipantPair,
  query
};
