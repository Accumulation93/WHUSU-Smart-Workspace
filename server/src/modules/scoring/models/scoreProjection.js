'use strict';

const pool = require('../../../config/db');

const FORMAT = 1;
const columns = 'CAST(org_revision AS CHAR) AS org, CAST(global_revision AS CHAR) AS global';

// 任职/身份变化也会改变应评范围和客观项。两个领域都只增不减，并用字符串保留精度。
async function getRevision(connection, orgId) {
  const [rows] = await connection.query(
    `SELECT org_id, CAST(SUM(version) AS CHAR) AS version FROM cache_domain_versions
      WHERE org_id IN ('*',?) AND domain IN ('scoring','directory') GROUP BY org_id`, [orgId]);
  return { org: rows.find(row => row.org_id === orgId)?.version || '0',
    global: rows.find(row => row.org_id === '*')?.version || '0' };
}

async function read(connection, orgId, activityId) {
  const revision = await getRevision(connection, orgId);
  const [rows] = await connection.query(
    `SELECT ${columns}, checksum, payload FROM scoring_result_projections
      WHERE org_id=? AND activity_id=? AND format_version=?`, [orgId, activityId, FORMAT]);
  const [manifest] = await connection.query(
    `SELECT r.id, HEX(v.stamp) AS stamp FROM score_records r
       LEFT JOIN scoring_input_revisions v ON v.record_id=r.id
      WHERE r.org_id=? AND r.activity_id=? ORDER BY r.submitted_at,r.id`, [orgId, activityId]);
  return { revision, saved: rows[0], manifest };
}

async function changed(connection, orgId, activityId, ids) {
  if (!ids.length) return [];
  const [rows] = await connection.query(
    `SELECT id, template_config_signature, calculation_context_snapshot,
            target_id, target_person_id, target_assignment_id, target_context_snapshot
       FROM score_records WHERE org_id=? AND activity_id=? AND id IN (?)`, [orgId, activityId, ids]);
  return rows;
}

// 只锁派生行，不锁提交用的版本计数器。落后于新提交的结果只作下一次计算的起点。
// 两个计算进程争用同一行时按两个单调版本比较，禁止旧工作覆盖更新的结果。
async function save(orgId, activityId, revision, checksum, payload, verified) {
  // 首份汇总不存在时，先 SELECT FOR UPDATE 会让各读者同时持有间隙锁，随后插入互相等待。
  // 用唯一键直接争取写入权。先判断内容，最后才更新版本列，旧计算不得更新任何一个字段。
  const allowed = 'org_revision <= VALUES(org_revision) AND global_revision <= VALUES(global_revision)';
  return pool.withTransaction(async connection => {
    const args = [orgId, activityId, FORMAT];
    await connection.query(
      `INSERT INTO scoring_result_projections
        (org_id,activity_id,format_version,org_revision,global_revision,checksum,payload,verified_at,refreshed_at)
        VALUES (?,?,?,?,?,?,?,UTC_TIMESTAMP(3),UTC_TIMESTAMP(3))
        ON DUPLICATE KEY UPDATE
          checksum=IF(${allowed},VALUES(checksum),checksum),
          payload=IF(${allowed},VALUES(payload),payload),
          verified_at=IF(${allowed} AND ?,VALUES(verified_at),verified_at),
          refreshed_at=IF(${allowed},VALUES(refreshed_at),refreshed_at),
          org_revision=IF(${allowed},VALUES(org_revision),org_revision),
          global_revision=IF(${allowed},VALUES(global_revision),global_revision)`,
      [...args, revision.org, revision.global, checksum, payload, verified]);
    // 驱动可能把重复键且内容未变也记作一行，直接核对本事务内实际保留的版本。
    const [rows] = await connection.query(
      `SELECT ${columns} FROM scoring_result_projections
        WHERE org_id=? AND activity_id=? AND format_version=?`, args);
    return rows[0].org === revision.org && rows[0].global === revision.global;
  });
}

async function publicStatus(orgId, activityId) {
  // 仅读取小型校验结果，不把整份答卷缓存传回服务进程。
  const [rows] = await pool.query(
    `SELECT CAST(COALESCE(SUM(IF(v.org_id='*',0,v.version)),0) AS CHAR) AS org,
            CAST(COALESCE(SUM(IF(v.org_id='*',v.version,0)),0) AS CHAR) AS global,
            (SELECT LOWER(HEX(checksum)) FROM scoring_result_projections
              WHERE org_id=? AND activity_id=? AND format_version=? AND checksum=UNHEX(SHA2(payload,256))) AS checksum
       FROM cache_domain_versions v WHERE v.org_id IN ('*',?) AND v.domain IN ('directory','scoring')`,
    [orgId, activityId, FORMAT, orgId]);
  return rows[0];
}

// 源表事务维护的版本差就是持久待办。按最久未处理排序，避免一个繁忙活动饿死其他活动。
async function next() {
  const [rows] = await pool.query(
    `SELECT a.org_id,a.id, (p.verified_at IS NULL OR p.verified_at < UTC_TIMESTAMP() - INTERVAL 30 MINUTE) AS verify
       FROM score_activities a
       LEFT JOIN scoring_result_projections p ON p.org_id=a.org_id AND p.activity_id=a.id AND p.format_version=?
       LEFT JOIN (SELECT org_id, SUM(version) version FROM cache_domain_versions
                  WHERE domain IN ('scoring','directory') GROUP BY org_id) v ON v.org_id=a.org_id
       LEFT JOIN (SELECT SUM(version) version FROM cache_domain_versions
                  WHERE org_id='*' AND domain IN ('scoring','directory')) g ON TRUE
      WHERE p.activity_id IS NULL OR p.org_revision<>COALESCE(v.version,0)
         OR p.global_revision<>COALESCE(g.version,0) OR p.verified_at < UTC_TIMESTAMP() - INTERVAL 30 MINUTE
      ORDER BY p.refreshed_at, a.is_current DESC, a.id LIMIT 8`, [FORMAT]);
  return rows;
}

module.exports = { read, changed, save, next, FORMAT, getRevision, publicStatus };
