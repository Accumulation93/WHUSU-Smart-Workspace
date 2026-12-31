'use strict';

const pool = require('../../config/db');
const { toMysqlUtc } = require('../../utils/dateTime');
const { MIN_LOG_DAYS, MAX_IMPORTANT_DAYS } = require('../../utils/logRetention');

// 仅轮换已确认的操作日志。合并、离任、永久删除、场地经办、线下引导和迁移事实不在清单内。
const sources = [
  {
    table: 'auth_audit_events', organization: 'organization_id', field: 'event_type', order: 'event_type',
    events: [
      'password_session_created', 'wechat_session_created', 'temporary_password_session_created',
      'auth_context_activated', 'admin_session_revoked', 'recovery_credential_configured',
      'admin_passphrase_configured', 'admin_passphrase_revoked', 'identity_claim_started',
      'identity_code_issued', 'identity_code_revoked', 'identity_claim_verified', 'auth_policy_updated',
      'account_recovery_started', 'account_wechat_recovered', 'account_frozen', 'account_unfrozen',
      'account_binding_reset', 'identity_invite_issued', 'identity_invites_revoked',
      'identity_invite_redeemed', 'admin_recovery_code_issued', 'admin_recovery_codes_revoked',
      'password_wechat_binding_created', 'membership_assignment_created', 'membership_assignment_updated',
      'organization_membership_reactivated', 'person_identity_corrected'
    ]
  },
  {
    table: 'authorization_changes', organization: 'org_id', field: 'action', order: 'org_id',
    events: ['rule_create', 'rule_update', 'rule_delete', 'scheme_draft', 'scheme_publish', 'scheme_restore',
      'scheme_rule_update', 'delegation_create', 'delegation_update', 'delegation_delete'],
    // 旧验签规则用 rule_update 判断是否继续授权。只清理仍能确认是手动规则的修改日志。
    guard: ` AND actor_context_id NOT LIKE 'migration:%'
      AND (action <> 'rule_update' OR EXISTS (
        SELECT 1 FROM authorization_rules r WHERE r.org_id=authorization_changes.org_id
          AND r.id=authorization_changes.target_id AND r.source_kind='manual'
      ))`
  },
  {
    table: 'admin_permission_audit_logs', organization: 'org_id', field: 'action', order: 'org_id',
    events: ['partial_update']
  },
  {
    table: 'organization_config_copy_changes', organization: 'org_id', field: 'action', order: 'org_id',
    events: ['share', 'revoke', 'receive_draft', 'apply', 'enable', 'share_batch', 'receive_batch',
      'revoke_batch', 'copy_batch', 'apply_batch', 'enable_batch_item'],
    guard: " AND actor_context_id NOT LIKE 'migration:%'"
  }
];

async function pruneAuthLogs(days) {
  if (!Number.isInteger(days) || days < MIN_LOG_DAYS || days > MAX_IMPORTANT_DAYS) throw new RangeError();
  // 部分旧表精度只有秒。向下取整，保证完整保留最后一秒。
  const cutoff = toMysqlUtc(Math.floor(Date.now() / 1000) * 1000 - days * 86400000);
  let count = 0;
  for (const { table, organization, field, events, order, guard = '' } of sources) {
    const expired = '?? IN (?) AND CAST(?? AS BINARY) IN (?) AND created_at < ?' + guard;
    const params = [field, events, field, events, cutoff];
    // 旧表没有全局时间索引，先只读选取候选主键，避免删除时扫描并锁住整张表。
    const [candidates] = await pool.query(
      `SELECT id, ?? AS org_id FROM ?? WHERE ${expired} ORDER BY ??,created_at,id LIMIT 250`,
      [organization, table, ...params, order]);
    const groups = new Map();
    for (const row of candidates) {
      if (!groups.has(row.org_id)) groups.set(row.org_id, []);
      groups.get(row.org_id).push(row.id);
    }
    for (const [orgId, ids] of groups) {
      // 未激活组织的登录事件没有组织，仍只允许与 NULL 精确匹配。
      const [result] = await pool.query(
        `DELETE FROM ?? WHERE ?? <=> ? AND id IN (?) AND ${expired} LIMIT 250`,
        [table, organization, orgId, ids, ...params]);
      count += result.affectedRows;
    }
  }
  return count;
}

module.exports = { pruneAuthLogs };
