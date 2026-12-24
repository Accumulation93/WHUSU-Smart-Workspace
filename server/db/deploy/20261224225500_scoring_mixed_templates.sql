-- 空值为旧的独立录入项。规则下的客观模板复用原值表和组织版本触发器。
SET @sql := IF(EXISTS(SELECT 1 FROM information_schema.columns
  WHERE table_schema=DATABASE() AND table_name='score_objective_items' AND column_name='rule_id'),
  'SELECT 1', 'ALTER TABLE score_objective_items ADD COLUMN rule_id VARCHAR(64) NULL');
PREPARE stmt FROM @sql;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;

SET @sql := IF(EXISTS(SELECT 1 FROM information_schema.statistics
  WHERE table_schema=DATABASE() AND table_name='score_objective_items' AND index_name='idx_objective_rule'),
  'SELECT 1', 'ALTER TABLE score_objective_items ADD INDEX idx_objective_rule (org_id,rule_id)');
PREPARE stmt FROM @sql;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;
