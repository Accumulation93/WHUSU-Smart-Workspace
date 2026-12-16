SET @scoring_unknown_previous_time_zone := @@SESSION.time_zone;
SET SESSION time_zone = '+00:00';

SET @has_score_question_weight := (
  SELECT COUNT(*)
    FROM information_schema.COLUMNS
   WHERE TABLE_SCHEMA = DATABASE()
     AND TABLE_NAME = 'score_questions'
     AND COLUMN_NAME = 'weight'
);
SET @sql := IF(
  @has_score_question_weight = 0,
  'ALTER TABLE score_questions ADD COLUMN weight DECIMAL(10,4) NOT NULL DEFAULT 1.0000 AFTER question',
  'SELECT 1'
);
PREPARE stmt FROM @sql;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;

SET @has_score_question_allow_unknown := (
  SELECT COUNT(*)
    FROM information_schema.COLUMNS
   WHERE TABLE_SCHEMA = DATABASE()
     AND TABLE_NAME = 'score_questions'
     AND COLUMN_NAME = 'allow_unknown'
);
SET @sql := IF(
  @has_score_question_allow_unknown = 0,
  'ALTER TABLE score_questions ADD COLUMN allow_unknown TINYINT(1) NOT NULL DEFAULT 0 AFTER weight',
  'SELECT 1'
);
PREPARE stmt FROM @sql;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;

SET @has_score_answer_is_unknown := (
  SELECT COUNT(*)
    FROM information_schema.COLUMNS
   WHERE TABLE_SCHEMA = DATABASE()
     AND TABLE_NAME = 'score_answers'
     AND COLUMN_NAME = 'is_unknown'
);
SET @sql := IF(
  @has_score_answer_is_unknown = 0,
  'ALTER TABLE score_answers ADD COLUMN is_unknown TINYINT(1) NOT NULL DEFAULT 0 AFTER score',
  'SELECT 1'
);
PREPARE stmt FROM @sql;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;

CREATE TABLE IF NOT EXISTS score_unknown_ratio_rules (
  id VARCHAR(64) NOT NULL PRIMARY KEY,
  template_id VARCHAR(64) NOT NULL,
  scope_type VARCHAR(32) NOT NULL,
  max_percent DECIMAL(5,2) NOT NULL,
  org_id VARCHAR(64) NOT NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  UNIQUE INDEX uk_surr_template_scope (template_id, scope_type),
  INDEX idx_surr_org (org_id),
  CONSTRAINT fk_surr_template FOREIGN KEY (template_id)
    REFERENCES score_question_templates(id) ON DELETE CASCADE,
  CONSTRAINT fk_surr_org FOREIGN KEY (org_id)
    REFERENCES organizations(id) ON DELETE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

DROP TRIGGER IF EXISTS cv_scoring_unknown_ratio_rules_i;
CREATE TRIGGER cv_scoring_unknown_ratio_rules_i AFTER INSERT ON score_unknown_ratio_rules FOR EACH ROW
  INSERT INTO cache_domain_versions (org_id, domain, version)
  VALUES (COALESCE(NEW.org_id, ''), 'scoring', 1)
  ON DUPLICATE KEY UPDATE version = version + 1;

DROP TRIGGER IF EXISTS cv_scoring_unknown_ratio_rules_u;
CREATE TRIGGER cv_scoring_unknown_ratio_rules_u AFTER UPDATE ON score_unknown_ratio_rules FOR EACH ROW
  INSERT INTO cache_domain_versions (org_id, domain, version)
  VALUES (COALESCE(NEW.org_id, ''), 'scoring', 1)
  ON DUPLICATE KEY UPDATE version = version + 1;

DROP TRIGGER IF EXISTS cv_scoring_unknown_ratio_rules_d;
CREATE TRIGGER cv_scoring_unknown_ratio_rules_d AFTER DELETE ON score_unknown_ratio_rules FOR EACH ROW
  INSERT INTO cache_domain_versions (org_id, domain, version)
  VALUES (COALESCE(OLD.org_id, ''), 'scoring', 1)
  ON DUPLICATE KEY UPDATE version = version + 1;

SET SESSION time_zone = @scoring_unknown_previous_time_zone;
