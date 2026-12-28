-- 只追加印章版本和可空引用，保留历史记录原有图像。旧服务仍可写入内联图像。
CREATE TABLE IF NOT EXISTS audit_stamp_image_versions (
  org_id VARCHAR(64) NOT NULL,
  version_hash CHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  image_data LONGTEXT NOT NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (org_id, version_hash)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

SET @add_stamp_version = IF(EXISTS (
  SELECT 1 FROM information_schema.columns
  WHERE table_schema = DATABASE() AND table_name = 'audit_submission_signatures'
    AND column_name = 'stamp_image_version'
), 'SELECT 1', 'ALTER TABLE audit_submission_signatures ADD COLUMN stamp_image_version CHAR(64) CHARACTER SET ascii COLLATE ascii_bin DEFAULT NULL, ALGORITHM=INSTANT');
PREPARE stamp_version_stmt FROM @add_stamp_version;
EXECUTE stamp_version_stmt;
DEALLOCATE PREPARE stamp_version_stmt;

DROP TRIGGER IF EXISTS cv_audit_stamp_versions_i;
CREATE TRIGGER cv_audit_stamp_versions_i
AFTER INSERT ON audit_stamp_image_versions FOR EACH ROW
  INSERT INTO cache_domain_versions (org_id, domain, version)
  VALUES (NEW.org_id, 'audit', 1)
  ON DUPLICATE KEY UPDATE version = version + 1;

DROP TRIGGER IF EXISTS cv_audit_stamp_versions_u;
CREATE TRIGGER cv_audit_stamp_versions_u
AFTER UPDATE ON audit_stamp_image_versions FOR EACH ROW
  INSERT INTO cache_domain_versions (org_id, domain, version)
  VALUES (NEW.org_id, 'audit', 1)
  ON DUPLICATE KEY UPDATE version = version + 1;

DROP TRIGGER IF EXISTS cv_audit_stamp_versions_d;
CREATE TRIGGER cv_audit_stamp_versions_d
AFTER DELETE ON audit_stamp_image_versions FOR EACH ROW
  INSERT INTO cache_domain_versions (org_id, domain, version)
  VALUES (OLD.org_id, 'audit', 1)
  ON DUPLICATE KEY UPDATE version = version + 1;

-- 首次审批前固化当前印章，避免让首位审核人等待大图写入。不复制或重写历史签名。
INSERT INTO audit_stamp_image_versions (org_id, version_hash, image_data)
SELECT DISTINCT s.org_id, SHA2(s.image_data, 256), s.image_data
  FROM stamps s
 WHERE s.image_data IS NOT NULL AND s.image_data <> ''
   AND NOT EXISTS (
     SELECT 1 FROM audit_stamp_image_versions v
      WHERE v.org_id = s.org_id AND v.version_hash = SHA2(s.image_data, 256)
   );
