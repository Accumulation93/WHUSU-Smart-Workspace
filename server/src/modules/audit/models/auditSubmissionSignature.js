const pool = require('../../../config/db');
const { getCurrentOrgId } = require('../../../utils/orgContext');
const { createHash } = require('node:crypto');
const { computeMaterialImageHash } = require('../utils/hashChain');
const { AuditApprovalIntegrityError, AUDIT_APPROVAL_INTEGRITY_CODES } = require('../services/auditApprovalIntegrity');

function invalidVersion() {
  throw new AuditApprovalIntegrityError(AUDIT_APPROVAL_INTEGRITY_CODES.MATERIAL_FILE_INVALID);
}

// 版本标识绑定完整 Data URL，签名链仍使用原有的图像字节摘要。
function versionOf(imageData) {
  return createHash('sha256').update(imageData, 'utf8').digest('hex');
}

async function storeStampVersion(db, orgId, stampId, imageData) {
  if (!stampId || !imageData) invalidVersion();
  const version = versionOf(imageData);
  const [rows] = await db.query(
    'SELECT SHA2(image_data, 256) AS actual FROM audit_stamp_image_versions WHERE org_id=? AND version_hash=? FOR SHARE',
    [orgId, version]
  );
  if (rows.length) {
    if (rows[0].actual !== version) invalidVersion();
  } else {
    // 授权章已在当前事务锁定。新图仅就地复制一次，不把大图再次发给数据库。
    const [result] = await db.query(
      `INSERT INTO audit_stamp_image_versions (org_id, version_hash, image_data)
       SELECT org_id, ?, image_data FROM stamps WHERE org_id=? AND id=? AND SHA2(image_data, 256)=?`,
      [version, orgId, stampId, version]
    );
    if (result.affectedRows !== 1) invalidVersion();
  }
  return version;
}

// 旧记录保留内联原图。缺失或漂移的历史版本不能用当前印章替代。
async function restoreImages(rows, orgId) {
  const versions = [...new Set(rows.map(row => row.stamp_image_version).filter(Boolean))];
  if (!versions.length) return rows;
  const [images] = await pool.query(
    'SELECT version_hash, image_data FROM audit_stamp_image_versions WHERE org_id=? AND version_hash IN (?)',
    [orgId, versions]
  );
  const byVersion = new Map();
  for (const image of images) {
    if (versionOf(image.image_data) !== image.version_hash) invalidVersion();
    byVersion.set(image.version_hash, {
      imageData: image.image_data, digest: computeMaterialImageHash(image.image_data)
    });
  }
  for (const row of rows) {
    if (!row.stamp_image_version) continue;
    const image = byVersion.get(row.stamp_image_version);
    if (!image || !image.digest || image.digest !== row.material_image_hash) invalidVersion();
    row.image_data = image.imageData;
  }
  return rows;
}

async function getBySubmissionId(submissionId, connection = pool) {
  const orgId = await getCurrentOrgId();
  const [rows] = await connection.query(
    `SELECT id, step_id, file_id, signature_type, position_x, position_y, signature_size, width_ratio,
            rotation_degrees, page, signer_hr_id, signer_context_snapshot, round, signed_at
       FROM audit_submission_signatures WHERE submission_id = ? AND org_id = ? ORDER BY signed_at, id`,
    [submissionId, orgId]
  );
  return rows;
}

async function getByStepId(stepId) {
  const orgId = await getCurrentOrgId();
  const [rows] = await pool.query(
    'SELECT * FROM audit_submission_signatures WHERE step_id = ? AND org_id = ? ORDER BY signed_at, id',
    [stepId, orgId]
  );
  return restoreImages(rows, orgId);
}

async function getByFileId(fileId) {
  const orgId = await getCurrentOrgId();
  const [rows] = await pool.query(
    'SELECT * FROM audit_submission_signatures WHERE file_id = ? AND org_id = ? ORDER BY signed_at, id',
    [fileId, orgId]
  );
  return restoreImages(rows, orgId);
}

async function getById(id) {
  const orgId = await getCurrentOrgId();
  const [rows] = await pool.query(
    'SELECT * FROM audit_submission_signatures WHERE id = ? AND org_id = ?',
    [id, orgId]
  );
  return (await restoreImages(rows, orgId))[0] || null;
}

/**
 * Get all signatures for a submission, ordered correctly for chain verification.
 * Returns signatures sorted by round, then signed_at within each round.
 */
async function getChainForVerification(submissionId) {
  const orgId = await getCurrentOrgId();
  const [rows] = await pool.query(
    'SELECT * FROM audit_submission_signatures WHERE submission_id = ? AND org_id = ? ORDER BY round, signed_at, id',
    [submissionId, orgId]
  );
  return restoreImages(rows, orgId);
}

/**
 * Get the last signature in a chain for a given file and round.
 * Used to determine the previous_signature_hash for a new signature.
 */
async function getLastSignature(fileId, round, conn) {
  const orgId = await getCurrentOrgId();
  const db = conn || pool;
  const [rows] = await db.query(
    `SELECT sig.signature_data_hash FROM audit_submission_signatures sig
     JOIN audit_submission_steps step ON step.id = sig.step_id AND step.org_id = sig.org_id
     WHERE sig.file_id = ? AND sig.round = ? AND sig.org_id = ?
     ORDER BY step.sort_order DESC, sig.signed_at DESC, sig.id DESC LIMIT 1`,
    [fileId, round, orgId]
  );
  return rows[0] || null;
}

async function create(id, data, conn) {
  const {
    submissionId, stepId, fileId, signatureType, imageData,
    positionX, positionY, size, rotation, page, signerHrId, round,
    previousSignatureHash, documentHashAtSigning, signatureDataHash, signedAt,
    materialImageHash, stampId, signerAssignmentId, signerContextSnapshot, hashVersion, widthRatio
  } = data;
  const orgId = await getCurrentOrgId();
  const db = conn || pool;
  const version = signatureType === 'stamp' ? await storeStampVersion(db, orgId, stampId, imageData) : null;
  await db.query(
    `INSERT INTO audit_submission_signatures
     (id, submission_id, step_id, file_id, signature_type, image_data, position_x, position_y, signature_size, rotation_degrees, page,
      signer_hr_id, round, previous_signature_hash, document_hash_at_signing, signature_data_hash, signed_at,
      material_image_hash, stamp_id, signer_assignment_id, signer_context_snapshot, hash_version, width_ratio, stamp_image_version, org_id)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      id, submissionId, stepId, fileId, signatureType || 'signature', version ? null : imageData || null,
      positionX || 0, positionY || 0, size || 1, rotation || 0, page || 1, signerHrId, round || 1,
      previousSignatureHash || null, documentHashAtSigning || '', signatureDataHash || '', signedAt || new Date(),
      materialImageHash || '', stampId || null, signerAssignmentId || null,
      signerContextSnapshot ? JSON.stringify(signerContextSnapshot) : null,
      Number(hashVersion) || 1, widthRatio == null ? null : widthRatio, version, orgId
    ]
  );
}

module.exports = { getBySubmissionId, getByStepId, getByFileId, getById, getChainForVerification, getLastSignature, create };
