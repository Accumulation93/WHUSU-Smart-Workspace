CREATE TABLE IF NOT EXISTS score_objective_items (
  id VARCHAR(64) NOT NULL PRIMARY KEY,
  org_id VARCHAR(64) NOT NULL,
  activity_id VARCHAR(64) NOT NULL,
  name VARCHAR(60) NOT NULL,
  weight DECIMAL(8,3) NOT NULL DEFAULT 1,
  importer_kind VARCHAR(16) NOT NULL,
  importer_id VARCHAR(64) NOT NULL,
  scope_type VARCHAR(16) NOT NULL,
  target_ids JSON NOT NULL,
  revision INT UNSIGNED NOT NULL DEFAULT 1,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  UNIQUE INDEX uk_objective_name (org_id, activity_id, name),
  UNIQUE INDEX uk_objective_scope (org_id, activity_id, id),
  CONSTRAINT fk_objective_activity FOREIGN KEY (activity_id) REFERENCES score_activities(id) ON DELETE CASCADE,
  CONSTRAINT fk_objective_org FOREIGN KEY (org_id) REFERENCES organizations(id) ON DELETE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS score_objective_values (
  org_id VARCHAR(64) NOT NULL,
  activity_id VARCHAR(64) NOT NULL,
  item_id VARCHAR(64) NOT NULL,
  target_id VARCHAR(64) NOT NULL,
  score DECIMAL(10,3) NOT NULL,
  imported_by VARCHAR(64) NOT NULL,
  imported_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (org_id, activity_id, item_id, target_id),
  CONSTRAINT fk_objective_item FOREIGN KEY (org_id, activity_id, item_id)
    REFERENCES score_objective_items(org_id, activity_id, id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

DROP TRIGGER IF EXISTS cv_score_objective_items_i;
CREATE TRIGGER cv_score_objective_items_i
AFTER INSERT ON score_objective_items FOR EACH ROW
  INSERT INTO cache_domain_versions (org_id, domain, version)
  VALUES (COALESCE(NEW.org_id, ''), 'scoring', 1)
  ON DUPLICATE KEY UPDATE version = version + 1;

DROP TRIGGER IF EXISTS cv_score_objective_items_u;
CREATE TRIGGER cv_score_objective_items_u
AFTER UPDATE ON score_objective_items FOR EACH ROW
  INSERT INTO cache_domain_versions (org_id, domain, version)
  VALUES (COALESCE(NEW.org_id, ''), 'scoring', 1)
  ON DUPLICATE KEY UPDATE version = version + 1;

DROP TRIGGER IF EXISTS cv_score_objective_items_d;
CREATE TRIGGER cv_score_objective_items_d
AFTER DELETE ON score_objective_items FOR EACH ROW
  INSERT INTO cache_domain_versions (org_id, domain, version)
  VALUES (COALESCE(OLD.org_id, ''), 'scoring', 1)
  ON DUPLICATE KEY UPDATE version = version + 1;

DROP TRIGGER IF EXISTS cv_score_objective_values_i;
CREATE TRIGGER cv_score_objective_values_i
AFTER INSERT ON score_objective_values FOR EACH ROW
  INSERT INTO cache_domain_versions (org_id, domain, version)
  VALUES (COALESCE(NEW.org_id, ''), 'scoring', 1)
  ON DUPLICATE KEY UPDATE version = version + 1;

DROP TRIGGER IF EXISTS cv_score_objective_values_u;
CREATE TRIGGER cv_score_objective_values_u
AFTER UPDATE ON score_objective_values FOR EACH ROW
  INSERT INTO cache_domain_versions (org_id, domain, version)
  VALUES (COALESCE(NEW.org_id, ''), 'scoring', 1)
  ON DUPLICATE KEY UPDATE version = version + 1;

DROP TRIGGER IF EXISTS cv_score_objective_values_d;
CREATE TRIGGER cv_score_objective_values_d
AFTER DELETE ON score_objective_values FOR EACH ROW
  INSERT INTO cache_domain_versions (org_id, domain, version)
  VALUES (COALESCE(OLD.org_id, ''), 'scoring', 1)
  ON DUPLICATE KEY UPDATE version = version + 1;
