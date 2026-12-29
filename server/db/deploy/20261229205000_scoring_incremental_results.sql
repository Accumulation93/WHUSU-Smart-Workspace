-- 只有派生状态。原始答卷及旧公示不回填。历史答卷在首次变化前使用初始标记。
CREATE TABLE IF NOT EXISTS scoring_input_revisions (
  record_id VARCHAR(64) NOT NULL PRIMARY KEY,
  stamp BINARY(16) NOT NULL,
  CONSTRAINT fk_sir_record FOREIGN KEY (record_id) REFERENCES score_records(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS scoring_result_projections (
  org_id VARCHAR(64) NOT NULL,
  activity_id VARCHAR(64) NOT NULL,
  format_version SMALLINT UNSIGNED NOT NULL,
  org_revision BIGINT UNSIGNED NOT NULL,
  global_revision BIGINT UNSIGNED NOT NULL,
  verified_at DATETIME(3) NOT NULL,
  refreshed_at DATETIME(3) NOT NULL,
  checksum BINARY(32) NOT NULL,
  payload LONGBLOB NOT NULL,
  PRIMARY KEY (org_id, activity_id, format_version),
  KEY idx_srp_check (verified_at),
  CONSTRAINT fk_srp_activity FOREIGN KEY (activity_id) REFERENCES score_activities(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 顺序读取只需组织、活动、提交时间和记录标识。避免每批复核反复加载整场大字段排序。
SET @score_order_index = IF(EXISTS(
  SELECT 1 FROM information_schema.statistics
   WHERE table_schema = DATABASE() AND table_name = 'score_records' AND index_name = 'idx_sr_projection_order'
), 'SELECT 1', 'ALTER TABLE score_records ADD INDEX idx_sr_projection_order (org_id,activity_id,submitted_at,id), ALGORITHM=INPLACE, LOCK=NONE');
PREPARE score_order_stmt FROM @score_order_index;
EXECUTE score_order_stmt;
DEALLOCATE PREPARE score_order_stmt;

-- 标记随主事务一起提交/回滚。原记录删除时外键清除标记，重建同 ID 也不能复用旧值。
CREATE TRIGGER IF NOT EXISTS cv_projection_score_records_i
AFTER INSERT ON score_records FOR EACH ROW
  INSERT INTO scoring_input_revisions (record_id, stamp) VALUES (NEW.id, RANDOM_BYTES(16))
  ON DUPLICATE KEY UPDATE stamp = VALUES(stamp);

CREATE TRIGGER IF NOT EXISTS cv_projection_score_records_u
AFTER UPDATE ON score_records FOR EACH ROW
  INSERT INTO scoring_input_revisions (record_id, stamp) VALUES (NEW.id, RANDOM_BYTES(16))
  ON DUPLICATE KEY UPDATE stamp = VALUES(stamp);

CREATE TRIGGER IF NOT EXISTS cv_projection_score_answers_i
AFTER INSERT ON score_answers FOR EACH ROW
  INSERT INTO scoring_input_revisions (record_id, stamp) VALUES (NEW.record_id, RANDOM_BYTES(16))
  ON DUPLICATE KEY UPDATE stamp = VALUES(stamp);

CREATE TRIGGER IF NOT EXISTS cv_projection_score_answers_u
AFTER UPDATE ON score_answers FOR EACH ROW
  INSERT INTO scoring_input_revisions (record_id, stamp) VALUES (NEW.record_id, RANDOM_BYTES(16)), (OLD.record_id, RANDOM_BYTES(16))
  ON DUPLICATE KEY UPDATE stamp = VALUES(stamp);

CREATE TRIGGER IF NOT EXISTS cv_projection_score_answers_d
AFTER DELETE ON score_answers FOR EACH ROW
  INSERT INTO scoring_input_revisions (record_id, stamp) VALUES (OLD.record_id, RANDOM_BYTES(16))
  ON DUPLICATE KEY UPDATE stamp = VALUES(stamp);
