-- 独立操作流水。记录发生时的组织和身份，不随成员、会话或业务记录的变化更新。
-- UUID 和完整性校验值按原始字节保存。二级索引由 InnoDB 追加自增主键，用于同毫秒翻页。
CREATE TABLE IF NOT EXISTS operation_ledger (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  trace_id BINARY(16) NOT NULL,
  kind ENUM('api','critical','ui') NOT NULL,
  created_at DATETIME(3) NOT NULL,
  org_id VARCHAR(96) NOT NULL,
  account_id VARCHAR(96) NOT NULL,
  person_id VARCHAR(96) NOT NULL,
  context_id VARCHAR(96) NOT NULL,
  assignment_id VARCHAR(96) NOT NULL,
  role VARCHAR(96) NOT NULL,
  operation VARCHAR(128) NOT NULL,
  http_status SMALLINT UNSIGNED NOT NULL,
  status VARCHAR(96) NOT NULL,
  detail JSON NOT NULL,
  integrity_hmac BINARY(32) NOT NULL,
  UNIQUE KEY uk_ledger_trace_kind (trace_id, kind),
  KEY idx_ledger_org_time (org_id, created_at),
  KEY idx_ledger_person_time (person_id, created_at),
  KEY idx_ledger_retention (kind, created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_bin;
