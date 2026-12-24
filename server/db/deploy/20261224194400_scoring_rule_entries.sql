-- 旧记录保留单分模式。沿用两张表的 scoring 版本触发器。
SET @sql := IF(
  EXISTS(SELECT 1 FROM information_schema.columns WHERE table_schema=DATABASE()
    AND table_name='score_objective_items' AND column_name='entry_config'),
  'SELECT 1', 'ALTER TABLE score_objective_items ADD COLUMN entry_config JSON NULL'
);
PREPARE stmt FROM @sql;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;

SET @sql := IF(
  EXISTS(SELECT 1 FROM information_schema.columns WHERE table_schema=DATABASE()
    AND table_name='score_objective_values' AND column_name='answers_json'),
  'SELECT 1', 'ALTER TABLE score_objective_values ADD COLUMN answers_json JSON NULL'
);
PREPARE stmt FROM @sql;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;
