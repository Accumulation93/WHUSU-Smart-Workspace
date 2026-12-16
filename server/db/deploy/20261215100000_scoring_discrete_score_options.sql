SET @scoring_score_options_previous_time_zone := @@SESSION.time_zone;
SET SESSION time_zone = '+00:00';

SET @has_score_question_options := (
  SELECT COUNT(*)
    FROM information_schema.COLUMNS
   WHERE TABLE_SCHEMA = DATABASE()
     AND TABLE_NAME = 'score_questions'
     AND COLUMN_NAME = 'score_options_json'
);
SET @sql := IF(
  @has_score_question_options = 0,
  'ALTER TABLE score_questions ADD COLUMN score_options_json JSON NULL AFTER step_value',
  'SELECT 1'
);
PREPARE stmt FROM @sql;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;

SET SESSION time_zone = @scoring_score_options_previous_time_zone;
