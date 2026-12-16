SET @scoring_policy_previous_time_zone := @@SESSION.time_zone;
SET SESSION time_zone = '+00:00';

CREATE TABLE IF NOT EXISTS score_unknown_ratio_policies (
  id VARCHAR(64) NOT NULL PRIMARY KEY,
  policy_key VARCHAR(128) NOT NULL,
  rule_id VARCHAR(64) NOT NULL,
  clause_id VARCHAR(64) DEFAULT NULL,
  scope_type VARCHAR(32) NOT NULL,
  template_ids_json JSON NOT NULL,
  max_percent DECIMAL(5,2) NOT NULL,
  org_id VARCHAR(64) NOT NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  UNIQUE INDEX uk_surp_rule_policy (rule_id, policy_key),
  INDEX idx_surp_rule (rule_id),
  INDEX idx_surp_clause (clause_id),
  INDEX idx_surp_org (org_id),
  CONSTRAINT fk_surp_rule FOREIGN KEY (rule_id)
    REFERENCES rate_target_rules(id) ON DELETE CASCADE,
  CONSTRAINT fk_surp_org FOREIGN KEY (org_id)
    REFERENCES organizations(id) ON DELETE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

INSERT IGNORE INTO score_unknown_ratio_policies
  (id, policy_key, rule_id, clause_id, scope_type, template_ids_json, max_percent, org_id)
SELECT
  CONCAT('legacy_surp_', MD5(CONCAT(clause_row.rule_id, ':', clause_row.clause_id, ':', config_row.template_id))),
  CONCAT('c:', clause_row.clause_id, ':legacy:', config_row.template_id),
  clause_row.rule_id,
  clause_row.clause_id,
  'clause_templates',
  JSON_ARRAY(config_row.template_id),
  legacy_rule.max_percent,
  clause_row.org_id
FROM clause_template_configs config_row
JOIN rate_rule_clauses clause_row
  ON clause_row.id = config_row.clause_id AND clause_row.org_id = config_row.org_id
JOIN score_unknown_ratio_rules legacy_rule
  ON legacy_rule.template_id = config_row.template_id
 AND legacy_rule.org_id = config_row.org_id
 AND legacy_rule.scope_type = 'record';

INSERT IGNORE INTO score_unknown_ratio_policies
  (id, policy_key, rule_id, clause_id, scope_type, template_ids_json, max_percent, org_id)
SELECT
  CONCAT('legacy_surp_total_', MD5(legacy_total.rule_id)),
  CONCAT('r:', legacy_total.rule_id, ':legacy_total'),
  legacy_total.rule_id,
  NULL,
  'scorer_total',
  legacy_total.template_ids_json,
  legacy_total.max_percent,
  legacy_total.org_id
FROM (
  SELECT
    template_rows.rule_id,
    template_rows.org_id,
    JSON_ARRAYAGG(template_rows.template_id) AS template_ids_json,
    MIN(template_rows.max_percent) AS max_percent
  FROM (
    SELECT
      clause_row.rule_id,
      clause_row.org_id,
      config_row.template_id,
      MIN(legacy_rule.max_percent) AS max_percent
    FROM clause_template_configs config_row
    JOIN rate_rule_clauses clause_row
      ON clause_row.id = config_row.clause_id AND clause_row.org_id = config_row.org_id
    JOIN score_unknown_ratio_rules legacy_rule
      ON legacy_rule.template_id = config_row.template_id
     AND legacy_rule.org_id = config_row.org_id
     AND legacy_rule.scope_type IN ('scorer_category', 'all_scorers')
    GROUP BY clause_row.rule_id, clause_row.org_id, config_row.template_id
  ) template_rows
  GROUP BY template_rows.rule_id, template_rows.org_id
) legacy_total;

DROP TRIGGER IF EXISTS cv_scoring_unknown_ratio_policies_i;
CREATE TRIGGER cv_scoring_unknown_ratio_policies_i AFTER INSERT ON score_unknown_ratio_policies FOR EACH ROW
  INSERT INTO cache_domain_versions (org_id, domain, version)
  VALUES (COALESCE(NEW.org_id, ''), 'scoring', 1)
  ON DUPLICATE KEY UPDATE version = version + 1;

DROP TRIGGER IF EXISTS cv_scoring_unknown_ratio_policies_u;
CREATE TRIGGER cv_scoring_unknown_ratio_policies_u AFTER UPDATE ON score_unknown_ratio_policies FOR EACH ROW
  INSERT INTO cache_domain_versions (org_id, domain, version)
  VALUES (COALESCE(NEW.org_id, ''), 'scoring', 1)
  ON DUPLICATE KEY UPDATE version = version + 1;

DROP TRIGGER IF EXISTS cv_scoring_unknown_ratio_policies_d;
CREATE TRIGGER cv_scoring_unknown_ratio_policies_d AFTER DELETE ON score_unknown_ratio_policies FOR EACH ROW
  INSERT INTO cache_domain_versions (org_id, domain, version)
  VALUES (COALESCE(OLD.org_id, ''), 'scoring', 1)
  ON DUPLICATE KEY UPDATE version = version + 1;

SET SESSION time_zone = @scoring_policy_previous_time_zone;
