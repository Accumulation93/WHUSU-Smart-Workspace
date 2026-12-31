'use strict';

const pool = require('../../../config/db');

const FORMAT = 2;
const BATCH_ROWS = 128;
const BATCH_BYTES = 1024 * 1024;
const keyPattern = /^[0-9a-f]{64}$/;

async function readParts(connection, orgId, activityId) {
  const [rows] = await connection.query(
    `SELECT part_key AS partKey, checksum, payload FROM scoring_result_projection_parts
      WHERE org_id=? AND activity_id=? AND format_version=?`, [orgId, activityId, FORMAT]);
  return rows;
}

// 与目录使用同一个一致性读。只传回校验值，公示查询不必将答卷载入应用进程。
async function checkParts(connection, orgId, activityId, entries) {
  if (!(entries instanceof Map) && (!Array.isArray(entries)
    || !entries.every(entry => Array.isArray(entry) && entry.length === 2))) return false;
  const expected = entries instanceof Map ? entries : new Map(entries);
  if (Array.isArray(entries) && entries.length !== expected.size) return false;
  const [rows] = await connection.query(
    `SELECT part_key AS partKey, LOWER(HEX(checksum)) AS digest, checksum=UNHEX(SHA2(payload,256)) AS intact
       FROM scoring_result_projection_parts WHERE org_id=? AND activity_id=? AND format_version=?`,
    [orgId, activityId, FORMAT]);
  return rows.length === expected.size && rows.every(row =>
    row.intact === 1 && expected.get(row.partKey) === row.digest);
}

async function writeParts(connection, scope, parts) {
  let rows = [];
  let bytes = 0;
  async function flush() {
    await connection.query(
      `INSERT INTO scoring_result_projection_parts
         (org_id,activity_id,format_version,part_key,checksum,payload) VALUES ?
       ON DUPLICATE KEY UPDATE checksum=VALUES(checksum),payload=VALUES(payload)`, [rows]);
    rows = [];
    bytes = 0;
  }
  for (const { partKey, checksum, payload } of parts) {
    // mysql2 的 query 将二进制转成十六进制。单个较大的分块单独发送。
    const size = payload.length * 2 + 1024;
    if (rows.length && (rows.length >= BATCH_ROWS || bytes + size > BATCH_BYTES)) await flush();
    rows.push([...scope, partKey, checksum, payload]);
    bytes += size;
  }
  if (rows.length) await flush();
}

async function saveParts(orgId, activityId, revision, checksum, payload, verified, baseChecksum, parts, removeKeys = []) {
  const scope = [orgId, activityId, FORMAT];
  const keys = new Set(removeKeys);
  let largest = payload.length;
  for (const part of parts) {
    if (!keyPattern.test(part.partKey) || keys.has(part.partKey)) {
      throw Object.assign(new TypeError(), { code: 'invalid_projection_part' });
    }
    keys.add(part.partKey);
    largest = Math.max(largest, part.payload.length);
  }
  return pool.withTransaction(async connection => {
    if (largest * 2 + 2048 > BATCH_BYTES) {
      const [[{ packet }]] = await connection.query('SELECT @@SESSION.max_allowed_packet AS packet');
      if (largest * 2 + 2048 > packet) {
        throw Object.assign(new RangeError(), { code: 'projection_packet_too_large' });
      }
    }
    if (baseChecksum == null) {
      const [active] = await connection.query('SELECT 1 FROM score_activities WHERE org_id=? AND id=?',
        [orgId, activityId]);
      if (!active.length) return false;
      // 首次只竞争唯一键，不对尚不存在的目录执行 SELECT FOR UPDATE。冲突方不写任何分块。
      try {
        await connection.query(
          `INSERT INTO scoring_result_projections
            (org_id,activity_id,format_version,org_revision,global_revision,checksum,payload,verified_at,refreshed_at)
           VALUES (?,?,?,?,?,?,?,UTC_TIMESTAMP(3),UTC_TIMESTAMP(3))`,
          [...scope, revision.org, revision.global, checksum, payload]);
      } catch (error) {
        if (error.code === 'ER_DUP_ENTRY') return false;
        throw error;
      }
    } else {
      // 只允许基于最初读到的目录合并差量。同版本修复也必须检查目录，不能覆盖先写入的修复。
      const [result] = await connection.query(
        `UPDATE scoring_result_projections
            SET org_revision=?,global_revision=?,checksum=?,payload=?,
                verified_at=IF(?,UTC_TIMESTAMP(3),verified_at),refreshed_at=UTC_TIMESTAMP(3)
          WHERE org_id=? AND activity_id=? AND format_version=? AND checksum=?
            AND org_revision<=CAST(? AS UNSIGNED) AND global_revision<=CAST(? AS UNSIGNED)`,
        [revision.org, revision.global, checksum, payload, verified, ...scope, baseChecksum, revision.org, revision.global]);
      if (!result.affectedRows) return false;
    }
    for (let i = 0; i < removeKeys.length; i += BATCH_ROWS) {
      await connection.query(
        `DELETE FROM scoring_result_projection_parts
          WHERE org_id=? AND activity_id=? AND format_version=? AND part_key IN (?)`,
        [...scope, removeKeys.slice(i, i + BATCH_ROWS)]);
    }
    await writeParts(connection, scope, parts);
    return true;
  });
}

module.exports = { FORMAT, readParts, checkParts, saveParts };
