-- 新分享按批次保存；旧单项记录保持原字节，由新接口作为单项历史批次读取。
CREATE TABLE IF NOT EXISTS organization_config_batches (
  id VARCHAR(64) NOT NULL PRIMARY KEY,
  source_org_id VARCHAR(64) NOT NULL,
  request_id VARCHAR(64) NOT NULL,
  request_hash CHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  enabled TINYINT NOT NULL DEFAULT 1,
  version BIGINT UNSIGNED NOT NULL DEFAULT 1,
  created_by_context_id VARCHAR(64) NOT NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  UNIQUE KEY uk_config_batch_request (source_org_id, request_id),
  CONSTRAINT fk_config_batch_org FOREIGN KEY (source_org_id) REFERENCES organizations(id),
  CONSTRAINT chk_config_batch_enabled CHECK (enabled IN (0,1))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS organization_config_batch_items (
  id VARCHAR(64) NOT NULL PRIMARY KEY,
  batch_id VARCHAR(64) NOT NULL,
  position INT UNSIGNED NOT NULL,
  kind VARCHAR(64) NOT NULL,
  source_record_id VARCHAR(64) NOT NULL,
  payload_json JSON NOT NULL,
  payload_hash CHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  UNIQUE KEY uk_config_batch_item (batch_id,kind,source_record_id),
  UNIQUE KEY uk_config_batch_position (batch_id,position),
  CONSTRAINT fk_config_batch_item FOREIGN KEY (batch_id) REFERENCES organization_config_batches(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS organization_config_batch_recipients (
  batch_id VARCHAR(64) NOT NULL,
  org_id VARCHAR(64) NOT NULL,
  state VARCHAR(16) NOT NULL DEFAULT 'available',
  version BIGINT UNSIGNED NOT NULL DEFAULT 1,
  share_version BIGINT UNSIGNED NULL,
  request_id VARCHAR(64) NULL,
  result_json JSON NULL,
  application_hash CHAR(64) CHARACTER SET ascii COLLATE ascii_bin NULL,
  received_at DATETIME(3) NULL,
  applied_at DATETIME(3) NULL,
  PRIMARY KEY (batch_id,org_id),
  UNIQUE KEY uk_config_batch_receive_request (org_id,request_id),
  KEY idx_config_batch_recipient (org_id,state,batch_id),
  CONSTRAINT fk_config_batch_recipient_batch FOREIGN KEY (batch_id) REFERENCES organization_config_batches(id),
  CONSTRAINT fk_config_batch_recipient_org FOREIGN KEY (org_id) REFERENCES organizations(id),
  CONSTRAINT chk_config_batch_recipient_state CHECK (state IN ('available','draft','applied'))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
