-- 旧活动默认人员评分且沿用原可见入口；对象作为同一活动的子记录。
SET @ext_exists = (SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='score_activities' AND COLUMN_NAME='target_kind');
SET @ext_sql = IF(@ext_exists=0, 'ALTER TABLE score_activities ADD COLUMN target_kind VARCHAR(16) NOT NULL DEFAULT ''person'', ADD COLUMN visibility_json JSON NULL, ADD COLUMN location_policy_json JSON NULL, ALGORITHM=INSTANT', 'SELECT 1');
PREPARE ext_stmt FROM @ext_sql;
EXECUTE ext_stmt;
DEALLOCATE PREPARE ext_stmt;
CREATE TABLE IF NOT EXISTS score_activity_objects (
 id VARCHAR(64) NOT NULL PRIMARY KEY,
 org_id VARCHAR(64) NOT NULL,
 activity_id VARCHAR(64) NOT NULL,
 name VARCHAR(200) NOT NULL,
 description TEXT NOT NULL,
 group_name VARCHAR(100) NOT NULL DEFAULT '',
 source_type VARCHAR(64) NOT NULL DEFAULT 'custom',
 source_id VARCHAR(64) NOT NULL DEFAULT '',
 sort_order INT NOT NULL DEFAULT 0,
 KEY idx_score_objects_activity (org_id,activity_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
SET @ext_exists = (SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='score_activity_objects' AND COLUMN_NAME='source_type');
SET @ext_sql = IF(@ext_exists=0, 'ALTER TABLE score_activity_objects ADD COLUMN source_type VARCHAR(64) NOT NULL DEFAULT ''custom'', ADD COLUMN source_id VARCHAR(64) NOT NULL DEFAULT '''', ALGORITHM=INSTANT', 'SELECT 1');
PREPARE ext_stmt FROM @ext_sql;
EXECUTE ext_stmt;
DEALLOCATE PREPARE ext_stmt;
DROP TRIGGER IF EXISTS cv_score_activity_objects_i;
CREATE TRIGGER cv_score_activity_objects_i AFTER INSERT ON score_activity_objects FOR EACH ROW
 INSERT INTO cache_domain_versions(org_id,domain,version) VALUES(NEW.org_id,'scoring',1) ON DUPLICATE KEY UPDATE version=version+1;
DROP TRIGGER IF EXISTS cv_score_activity_objects_u;
CREATE TRIGGER cv_score_activity_objects_u AFTER UPDATE ON score_activity_objects FOR EACH ROW
 INSERT INTO cache_domain_versions(org_id,domain,version) VALUES(NEW.org_id,'scoring',1) ON DUPLICATE KEY UPDATE version=version+1;
DROP TRIGGER IF EXISTS cv_score_activity_objects_d;
CREATE TRIGGER cv_score_activity_objects_d AFTER DELETE ON score_activity_objects FOR EACH ROW
 INSERT INTO cache_domain_versions(org_id,domain,version) VALUES(OLD.org_id,'scoring',1) ON DUPLICATE KEY UPDATE version=version+1;
