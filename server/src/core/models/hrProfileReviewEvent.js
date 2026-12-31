const pool = require('../../config/db');
const { generateId, safeString } = require('../../utils/helpers');
const { recordChange } = require('../../utils/operationContext');

const SELF_SUBMIT_ACTION = 'submitted';
const ADMIN_MAINTAIN_ACTION = 'maintained';

// 正式资料和待审资料仅由资料表保存，审核事件保留经办关系及业务所需的审核意见。
async function create(data, connection = pool) {
  await connection.query(
    `INSERT INTO hr_profile_review_events
       (id, record_id, action, reason, reviewer_person_id, reviewer_context_id, org_id)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
    [
      generateId(),
      safeString(data.recordId),
      safeString(data.action),
      safeString(data.reason) || null,
      safeString(data.reviewerPersonId) || null,
      safeString(data.reviewerContextId) || null,
      safeString(data.organizationId)
    ]
  );
  if (['approve', 'reject', SELF_SUBMIT_ACTION, ADMIN_MAINTAIN_ACTION].includes(data.action)) {
    recordChange({ entity: 'hr_profile_review', id: safeString(data.recordId), action: data.action }, connection);
  }
}

// 已按时间和主键倒序，每类只保留首条，审核通过和驳回不参与。
function rememberSubmission(group, row) {
  const slot = row.action === SELF_SUBMIT_ACTION ? 'self' : 'admin';
  if (!group[slot]) group[slot] = row;
}

async function getReviewHistory(recordId, organizationId) {
  const [rows] = await pool.query(
    `SELECT event_row.id, event_row.action, event_row.reason,
            event_row.reviewer_person_id, event_row.reviewer_context_id,
            event_row.action IN (?, ?) AS is_submission,
            event_row.created_at, reviewer.name AS reviewer_name
       FROM hr_profile_review_events event_row
       LEFT JOIN persons reviewer ON reviewer.id = event_row.reviewer_person_id
      WHERE event_row.record_id = ? AND event_row.org_id = ?
      ORDER BY event_row.created_at DESC, event_row.id DESC`,
    [SELF_SUBMIT_ACTION, ADMIN_MAINTAIN_ACTION, safeString(recordId), safeString(organizationId)]
  );
  const submissions = { self: null, admin: null };
  for (const row of rows) {
    if (row.is_submission) rememberSubmission(submissions, row);
    if (submissions.self && submissions.admin) break;
  }
  return { reviewHistory: rows, submissions };
}

// 提交类动作分成两组看待：本人提交（submitted）与管理员维护（maintained）。
// 两组各自保留“最近一次”，谁都不会覆盖对方；审核通过与驳回属于处理结果，不计入。
async function listLatestSubmissionsByRecordIds(recordIds, organizationId) {
  const ids = Array.from(new Set((recordIds || []).map((item) => safeString(item)).filter(Boolean)));
  if (!ids.length) return new Map();
  const [rows] = await pool.query(
    `SELECT event_row.record_id, event_row.action, event_row.created_at,
            event_row.reviewer_person_id, reviewer.name AS reviewer_name
       FROM hr_profile_review_events event_row
       LEFT JOIN persons reviewer ON reviewer.id = event_row.reviewer_person_id
      WHERE event_row.org_id = ? AND event_row.record_id IN (?) AND event_row.action IN (?, ?)
      ORDER BY event_row.created_at DESC, event_row.id DESC`,
    [safeString(organizationId), ids, SELF_SUBMIT_ACTION, ADMIN_MAINTAIN_ACTION]
  );
  const latest = new Map();
  rows.forEach((row) => {
    const key = safeString(row.record_id);
    if (!key) return;
    if (!latest.has(key)) latest.set(key, { self: null, admin: null });
    rememberSubmission(latest.get(key), row);
  });
  return latest;
}

module.exports = {
  create,
  getReviewHistory,
  listLatestSubmissionsByRecordIds
};
