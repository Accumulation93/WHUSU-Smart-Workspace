'use strict';

const pool = require('../../../config/db');

const { createHash } = require('node:crypto');
const parts = require('./scoreProjectionParts');
const { FORMAT } = parts;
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
  return { revision, saved: rows[0], manifest,
    blocks: rows.length ? await parts.readParts(connection, orgId, activityId) : [] };
}

async function changed(connection, orgId, activityId, ids) {
  if (!ids.length) return [];
  const [rows] = await connection.query(
    `SELECT id, template_config_signature, calculation_context_snapshot,
            target_id, target_person_id, target_assignment_id, target_context_snapshot
       FROM score_records WHERE org_id=? AND activity_id=? AND id IN (?)`, [orgId, activityId, ids]);
  return rows;
}

function directory(saved, orgId, activityId) {
  if (!saved || !saved.checksum.equals(createHash('sha256').update(saved.payload).digest())) return null;
  try {
    const value = JSON.parse(saved.payload.toString());
    if (value.orgId !== orgId || value.activityId !== activityId || value.format !== FORMAT
      || value.revision?.org !== saved.org || value.revision?.global !== saved.global
      || !Array.isArray(value.entries)) return null;
    const entries = new Map(value.entries);
    if (entries.size !== value.entries.length || value.entries.some(([key, sum]) =>
      !/^[a-f0-9]{64}$/.test(key) || !/^[a-f0-9]{64}$/.test(sum))) return null;
    return entries;
  } catch { return null; }
}

async function publicStatus(orgId, activityId) {
  return pool.withTransaction(async connection => {
    const revision = await getRevision(connection, orgId);
    const [rows] = await connection.query(
      `SELECT ${columns}, checksum, payload FROM scoring_result_projections
        WHERE org_id=? AND activity_id=? AND format_version=?`, [orgId, activityId, FORMAT]);
    const saved = rows[0];
    const entries = directory(saved, orgId, activityId);
    const ready = entries && saved.org === revision.org && saved.global === revision.global
      && await parts.checkParts(connection, orgId, activityId, entries);
    return { ...revision, checksum: ready ? saved.checksum.toString('hex') : null };
  });
}

// 同版本内容缺损时仅通知后台提前复核，不能把旧请求的修复标记写到新版本。
async function requestRepair(orgId, activityId, checksum) {
  await pool.query(
    `UPDATE scoring_result_projections SET verified_at=UTC_TIMESTAMP() - INTERVAL 31 MINUTE
       WHERE org_id=? AND activity_id=? AND format_version=? AND checksum=?
         AND verified_at >= UTC_TIMESTAMP() - INTERVAL 30 MINUTE`, [orgId, activityId, FORMAT, checksum]);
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

module.exports = { read, changed, next, FORMAT, getRevision, publicStatus, directory, requestRepair };
