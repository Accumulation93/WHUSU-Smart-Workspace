SET @scoring_activity_policy_previous_time_zone := @@SESSION.time_zone;
SET SESSION time_zone = '+00:00';

CREATE TABLE IF NOT EXISTS score_activity_unknown_ratio_policies (
  id VARCHAR(64) NOT NULL PRIMARY KEY,
  policy_key VARCHAR(128) NOT NULL,
  activity_id VARCHAR(64) NOT NULL,
  scope_type VARCHAR(32) NOT NULL,
  max_percent DECIMAL(5,2) NOT NULL,
  org_id VARCHAR(64) NOT NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  UNIQUE INDEX uk_saurp_activity_scope (activity_id, scope_type),
  UNIQUE INDEX uk_saurp_activity_key (activity_id, policy_key),
  INDEX idx_saurp_org (org_id),
  CONSTRAINT fk_saurp_activity FOREIGN KEY (activity_id)
    REFERENCES score_activities(id) ON DELETE CASCADE,
  CONSTRAINT fk_saurp_org FOREIGN KEY (org_id)
    REFERENCES organizations(id) ON DELETE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

DROP TRIGGER IF EXISTS cv_scoring_activity_unknown_ratio_policies_i;
CREATE TRIGGER cv_scoring_activity_unknown_ratio_policies_i
AFTER INSERT ON score_activity_unknown_ratio_policies FOR EACH ROW
  INSERT INTO cache_domain_versions (org_id, domain, version)
  VALUES (COALESCE(NEW.org_id, ''), 'scoring', 1)
  ON DUPLICATE KEY UPDATE version = version + 1;

DROP TRIGGER IF EXISTS cv_scoring_activity_unknown_ratio_policies_u;
CREATE TRIGGER cv_scoring_activity_unknown_ratio_policies_u
AFTER UPDATE ON score_activity_unknown_ratio_policies FOR EACH ROW
  INSERT INTO cache_domain_versions (org_id, domain, version)
  VALUES (COALESCE(NEW.org_id, ''), 'scoring', 1)
  ON DUPLICATE KEY UPDATE version = version + 1;

DROP TRIGGER IF EXISTS cv_scoring_activity_unknown_ratio_policies_d;
CREATE TRIGGER cv_scoring_activity_unknown_ratio_policies_d
AFTER DELETE ON score_activity_unknown_ratio_policies FOR EACH ROW
  INSERT INTO cache_domain_versions (org_id, domain, version)
  VALUES (COALESCE(OLD.org_id, ''), 'scoring', 1)
  ON DUPLICATE KEY UPDATE version = version + 1;

SET SESSION time_zone = @scoring_activity_policy_previous_time_zone;
