-- 只新增派生数据表。版本 1 的整场汇总仍由原程序读取，版本 2 的目录与各被评分人分块原子更新。
CREATE TABLE IF NOT EXISTS scoring_result_projection_parts (
  org_id VARCHAR(64) NOT NULL,
  activity_id VARCHAR(64) NOT NULL,
  format_version SMALLINT UNSIGNED NOT NULL,
  part_key CHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  checksum BINARY(32) NOT NULL,
  payload LONGBLOB NOT NULL,
  PRIMARY KEY (org_id, activity_id, format_version, part_key),
  CONSTRAINT fk_srp_part_directory FOREIGN KEY (org_id, activity_id, format_version)
    REFERENCES scoring_result_projections(org_id, activity_id, format_version) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
