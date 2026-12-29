-- 现有任务索引先按评分人排列，不能定位单个被评人。历史人员编号与自然人编号复用各自已有索引。
SET @score_target_index = IF(EXISTS(
  SELECT 1 FROM information_schema.statistics
   WHERE table_schema = DATABASE() AND table_name = 'score_records' AND index_name = 'idx_sr_target_assignment'
   GROUP BY index_name
   HAVING GROUP_CONCAT(column_name ORDER BY seq_in_index) = 'org_id,activity_id,target_assignment_id'
      AND MIN(is_visible) = 'YES'
), 'SELECT 1', 'ALTER TABLE score_records ADD INDEX idx_sr_target_assignment (org_id,activity_id,target_assignment_id), ALGORITHM=INPLACE, LOCK=NONE');
PREPARE score_target_stmt FROM @score_target_index;
EXECUTE score_target_stmt;
DEALLOCATE PREPARE score_target_stmt;
