'use strict';

const pool = require('../../config/db');

// 与授权写入保持一致，先按数据库顺序锁涉及组织，再锁账号，最后锁分享、批次及草稿。
// 预读只确定不可变的组织归属；权限、版本、状态在获得锁后仍由业务重新核验。
async function transaction(reference, options, work) {
  return pool.withTransaction(async connection => {
    const ids = new Set([reference.organizationId, ...(options.targetOrganizationIds || [])]);
    let rows = [];
    if (options.batchId) {
      [rows] = await connection.query(`SELECT b.source_org_id FROM organization_config_batches b WHERE b.id=?
        AND (b.source_org_id=? OR EXISTS (SELECT 1 FROM organization_config_batch_recipients r WHERE r.batch_id=b.id AND r.org_id=?))`,
      [options.batchId, reference.organizationId, reference.organizationId]);
    } else if (options.shareId) {
      [rows] = await connection.query(`SELECT source_org_id,target_org_id FROM organization_config_shares WHERE id=?
        AND (source_org_id=? OR target_org_id=?)`, [options.shareId, reference.organizationId, reference.organizationId]);
    } else if (options.draftId) {
      [rows] = await connection.query(`SELECT s.source_org_id,s.target_org_id FROM organization_config_copy_drafts d
        JOIN organization_config_shares s ON s.id=d.share_id AND s.target_org_id=d.org_id WHERE d.id=? AND d.org_id=?`,
      [options.draftId, reference.organizationId]);
    }
    for (const row of rows) {
      if (row.source_org_id) ids.add(row.source_org_id);
      if (row.target_org_id) ids.add(row.target_org_id);
    }
    const [organizations] = await connection.query('SELECT id FROM organizations WHERE id IN (?) ORDER BY id', [[...ids]]);
    if (organizations.length !== ids.size) throw Object.assign(new Error('config_copy_missing'), { code: 'config_copy_missing' });
    for (const organization of organizations) {
      const [locked] = await connection.query('SELECT id FROM organizations WHERE id=? FOR UPDATE', [organization.id]);
      if (!locked.length) throw Object.assign(new Error('config_copy_missing'), { code: 'config_copy_missing' });
    }
    if (reference.accountId) await connection.query('SELECT id FROM accounts WHERE id=? FOR UPDATE', [reference.accountId]);
    return work(connection);
  });
}

module.exports = { transaction };
