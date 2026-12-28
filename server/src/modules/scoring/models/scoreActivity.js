const pool = require('../../../config/db');
const { getCurrentOrgId } = require('../../../utils/orgContext');

async function getAll(connection = pool, organizationId) {
  const orgId = organizationId || await getCurrentOrgId();
  const [rows] = await connection.query('SELECT * FROM score_activities WHERE org_id = ? ORDER BY created_at DESC', [orgId]);
  return rows;
}

async function getById(id, connection = pool, organizationId) {
  const orgId = organizationId || await getCurrentOrgId();
  const [rows] = await connection.query('SELECT * FROM score_activities WHERE id = ? AND org_id = ?', [id, orgId]);
  return rows[0] || null;
}

async function getCurrent(connection = pool, organizationId) {
  const orgId = organizationId || await getCurrentOrgId();
  const [rows] = await connection.query('SELECT * FROM score_activities WHERE is_current = 1 AND org_id = ? LIMIT 1', [orgId]);
  return rows[0] || null;
}

async function getLatestPublished(connection = pool, organizationId) {
  const orgId = organizationId || await getCurrentOrgId();
  const [rows] = await connection.query(
    `SELECT activity.*
       FROM result_publications publication
       INNER JOIN score_activities activity
         ON activity.id = publication.activity_id
        AND activity.org_id = publication.org_id
      WHERE publication.is_published = 1
        AND publication.org_id = ?
      ORDER BY publication.published_at DESC, publication.updated_at DESC, activity.created_at DESC
      LIMIT 1`,
    [orgId]
  );
  return rows[0] || null;
}

async function listPublished(connection = pool, organizationId) {
  const orgId = organizationId || await getCurrentOrgId();
  const [rows] = await connection.query(
    `SELECT activity.*, publication.id AS publication_id, publication.published_at
       FROM result_publications publication
       INNER JOIN score_activities activity
         ON activity.id = publication.activity_id
        AND activity.org_id = publication.org_id
      WHERE publication.is_published = 1
        AND publication.org_id = ?
      ORDER BY publication.published_at DESC, publication.updated_at DESC, activity.created_at DESC`,
    [orgId]
  );
  return rows;
}

async function create(id, data) {
  const { name, description, startDate, endDate, isCurrent, isPaused, createdBy } = data;
  const orgId = await getCurrentOrgId();
  await pool.query(
    `INSERT INTO score_activities
       (id, name, description, start_date, end_date, is_current,
        is_paused, created_by, org_id)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [id, name || '', description || '', startDate || null, endDate || null, isCurrent ? 1 : 0,
     isPaused ? 1 : 0, createdBy || '', orgId]
  );
}

async function update(id, data) {
  const { name, description, startDate, endDate, isCurrent, isPaused, updatedBy, updatedAt } = data;
  const orgId = await getCurrentOrgId();
  if (isPaused != null) {
    await pool.query(
      `UPDATE score_activities SET name = ?, description = ?, start_date = ?, end_date = ?,
       is_current = ?, is_paused = ?, updated_by = ?, updated_at = ? WHERE id = ? AND org_id = ?`,
      [name || '', description || '', startDate || null, endDate || null,
       isCurrent ? 1 : 0, isPaused ? 1 : 0, updatedBy || '', updatedAt || null, id, orgId]
    );
  } else {
    await pool.query(
      `UPDATE score_activities SET name = ?, description = ?, start_date = ?, end_date = ?,
       is_current = ?, updated_by = ?, updated_at = ? WHERE id = ? AND org_id = ?`,
      [name || '', description || '', startDate || null, endDate || null,
       isCurrent ? 1 : 0, updatedBy || '', updatedAt || null, id, orgId]
    );
  }
}

async function remove(id) {
  const orgId = await getCurrentOrgId();
  await pool.query('DELETE FROM score_activities WHERE id = ? AND org_id = ?', [id, orgId]);
}

async function clearAllCurrent() {
  const orgId = await getCurrentOrgId();
  await pool.query('UPDATE score_activities SET is_current = 0 WHERE is_current = 1 AND org_id = ?', [orgId]);
}

async function togglePause(id, isPaused) {
  const orgId = await getCurrentOrgId();
  await pool.query(
    'UPDATE score_activities SET is_paused = ? WHERE id = ? AND org_id = ?',
    [isPaused ? 1 : 0, id, orgId]
  );
}

module.exports = { getAll, getById, getCurrent, getLatestPublished, listPublished, create, update, remove, clearAllCurrent, togglePause };

// 显式活动和旧版当前活动都经过可见范围检查；请求不能借活动编号绕过目录。
async function selectedForRequest(req) {
  const id = String(req.body && req.body.activityId || '').trim();
  const row = id ? await getById(id) : await getCurrent();
  if (!row) return null;
  const reference = require('../../../core/services/authorizationReference').referenceFromRequest(req);
  // 预读在同一事务快照内检查会话和可见范围。写入时由 requireSubmissionActivity 加锁重验。
  if (reference) return pool.withTransaction(connection =>
    require('./activityExtension').requireVisible(connection, reference.organizationId, row.id, reference, { lock: false }));
  return row;
}
module.exports.selectedForRequest = selectedForRequest;
