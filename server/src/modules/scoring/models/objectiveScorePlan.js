'use strict';

const scoringTargets = require('./scoringTargets');

function applicableIds(item, available) {
  if (item.scope_type === 'all') return available;
  const ids = typeof item.target_ids === 'string' ? JSON.parse(item.target_ids) : item.target_ids;
  return new Set(ids.filter(id => available.has(id)));
}

// 一次读取同一活动的配置和当前值，避免编辑或覆盖时混用两个版本。
async function load(connection, orgId, activityId) {
  const [rows] = await connection.query(
    `SELECT i.id, i.name, i.scope_type, i.target_ids, i.weight, i.revision, i.rule_id, i.entry_config, a.target_kind, a.visibility_json, t.name AS template_name,
            JSON_UNQUOTE(JSON_EXTRACT(i.entry_config,'$.categoryName')) AS category_name,
            (SELECT JSON_OBJECTAGG(v.target_id, v.score) FROM score_objective_values v
              WHERE v.org_id = i.org_id AND v.activity_id = i.activity_id AND v.item_id = i.id) AS scores
       FROM score_objective_items i
       JOIN score_activities a ON a.id = i.activity_id AND a.org_id = i.org_id
       LEFT JOIN score_question_templates t ON t.org_id=i.org_id AND t.id=JSON_UNQUOTE(JSON_EXTRACT(i.entry_config,'$.templateId'))
      WHERE i.org_id = ? AND i.activity_id = ?
      ORDER BY i.created_at, i.id`, [orgId, activityId]);
  if (!rows.length) return [];
  const activity = { id: activityId, target_kind: rows[0].target_kind, visibility_json: rows[0].visibility_json };
  const targets = await scoringTargets.listTargets(orgId, activity, connection);
  const available = new Set(targets.filter(row => row.isAvailable !== false).map(row => row.id));
  const members = activity.target_kind !== 'object' ? targets : rows.some(row => row.rule_id)
    ? await require('../services/participants').listParticipants(orgId, 'assignment', connection) : [];
  return rows.map(row => {
    const values = typeof row.scores === 'string' ? JSON.parse(row.scores) : row.scores;
    const scores = new Map(Object.entries(values || {}).map(([id, score]) => [id, Number(score)]));
    return { id: row.id, name: row.rule_id ? row.template_name : row.name, categoryName: row.category_name || '', revision: Number(row.revision), weight: Number(row.weight),
      targetIds: row.rule_id ? require('./mixedTemplates').resolve(row, activity, members, targets).ids : applicableIds(row, available), scores };
  });
}

module.exports = { applicableIds, load };
