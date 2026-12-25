-- 保留原规则、岗位主键、历史评分和旧客户端字段，仅补齐人员条件。
SET @scope_sql = IF(EXISTS(SELECT 1 FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='rate_target_rules' AND COLUMN_NAME='scorer_criteria'), 'SELECT 1', 'ALTER TABLE rate_target_rules ADD COLUMN scorer_criteria JSON NULL, ALGORITHM=INSTANT');
PREPARE scope_stmt FROM @scope_sql;
EXECUTE scope_stmt;
DEALLOCATE PREPARE scope_stmt;
SET @scope_sql = IF(EXISTS(SELECT 1 FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='rate_rule_clauses' AND COLUMN_NAME='target_criteria'), 'SELECT 1', 'ALTER TABLE rate_rule_clauses ADD COLUMN target_criteria JSON NULL, ALGORITHM=INSTANT');
PREPARE scope_stmt FROM @scope_sql;
EXECUTE scope_stmt;
DEALLOCATE PREPARE scope_stmt;
SET @scope_sql = IF(EXISTS(SELECT 1 FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='rate_rule_clauses' AND COLUMN_NAME='target_assignment_ids'), 'SELECT 1', 'ALTER TABLE rate_rule_clauses ADD COLUMN target_assignment_ids JSON NULL, ALGORITHM=INSTANT');
PREPARE scope_stmt FROM @scope_sql;
EXECUTE scope_stmt;
DEALLOCATE PREPARE scope_stmt;
SET @scope_sql = IF(EXISTS(SELECT 1 FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='rate_target_rules' AND COLUMN_NAME IN ('scorer_department_id','scorer_identity_id') AND IS_NULLABLE='NO'), 'ALTER TABLE rate_target_rules MODIFY scorer_department_id VARCHAR(64) NULL, MODIFY scorer_identity_id VARCHAR(64) NULL', 'SELECT 1');
PREPARE scope_stmt FROM @scope_sql;
EXECUTE scope_stmt;
DEALLOCATE PREPARE scope_stmt;

UPDATE rate_target_rules SET scorer_criteria=JSON_OBJECT(
  'departmentIds',JSON_ARRAY(scorer_department_id),'workGroupIds',NULL,
  'identityIds',JSON_ARRAY(scorer_identity_id),'natureIds',nature_ids), updated_at=updated_at
WHERE scorer_selection='conditions' AND scorer_criteria IS NULL;

UPDATE rate_rule_clauses SET target_criteria=JSON_OBJECT(
  'departmentIds',IF(scope_type IN ('same_department_all','same_department_identity','same_work_group_all','same_work_group_identity'),'same',NULL),
  'workGroupIds',IF(scope_type IN ('same_work_group_all','same_work_group_identity'),'same',NULL),
  'identityIds',CAST(IF(scope_type IN ('same_department_identity','same_work_group_identity','identity_only'),JSON_ARRAY(target_identity_id),NULL) AS JSON),
  'natureIds',nature_ids)
WHERE scope_type IN ('same_department_all','same_department_identity','same_work_group_all','same_work_group_identity','all_people','identity_only')
  AND target_criteria IS NULL;
