'use strict';

const { generateId } = require('../../../utils/helpers');
const { authorizationError } = require('../../../core/services/authorizationError');

function reject(code) { throw Object.assign(new Error(code), { code }); }
function json(value, fallback) { return value == null ? fallback : typeof value === 'string' ? JSON.parse(value) : value; }
const VISIBILITY_DIMENSIONS = Object.freeze({ natureIds: ['assignment_natures', 'natureId'], departmentIds: ['departments', 'departmentId'], identityCategoryIds: ['identities', 'identityCategoryId'], workGroupIds: ['work_groups', 'workGroupId'] });
function visibilityIds(value) {
  if (!Array.isArray(value) || value.length > 2000 || value.some(id => typeof id !== 'string' || !id.trim() || id !== id.trim() || id.length > 64)) reject('scoring_visibility_invalid');
  return [...new Set(value)];
}
function visibility(value) {
  const data = json(value, { mode: 'all', assignmentIds: [] });
  if (!data || !['all', 'specified'].includes(data.mode) || !Array.isArray(data.assignmentIds)
    || data.assignmentIds.some(id => typeof id !== 'string' || !id.trim())) reject('scoring_visibility_invalid');
  const assignmentIds = visibilityIds(data.assignmentIds);
  const groups = Object.hasOwn(data, 'conditionGroups') ? data.conditionGroups : [];
  if (!Array.isArray(groups) || groups.length > 100) reject('scoring_visibility_invalid');
  const conditionGroups = groups.map(group => {
    if (!group || typeof group !== 'object' || Array.isArray(group) || Object.keys(group).some(key => !Object.hasOwn(VISIBILITY_DIMENSIONS, key))) reject('scoring_visibility_invalid');
    const normalized = {};
    for (const key of Object.keys(VISIBILITY_DIMENSIONS)) normalized[key] = visibilityIds(Object.hasOwn(group, key) ? group[key] : []);
    if (!Object.values(normalized).some(ids => ids.length)) reject('scoring_visibility_invalid');
    return normalized;
  });
  return { mode: data.mode, assignmentIds: data.mode === 'all' ? [] : assignmentIds, conditionGroups: data.mode === 'all' ? [] : conditionGroups };
}
function locationPolicy(value) {
  const data = json(value, { enabled: false, latitude: null, longitude: null, radiusMeters: 200 });
  if (!data || typeof data.enabled !== 'boolean') reject('scoring_location_policy_invalid');
  if (!data.enabled) return { enabled: false, latitude: null, longitude: null, radiusMeters: 200 };
  if (typeof data.latitude !== 'number' || !Number.isFinite(data.latitude) || Math.abs(data.latitude) > 90
    || typeof data.longitude !== 'number' || !Number.isFinite(data.longitude) || Math.abs(data.longitude) > 180
    || typeof data.radiusMeters !== 'number' || !Number.isFinite(data.radiusMeters) || data.radiusMeters < 50 || data.radiusMeters > 10000) reject('scoring_location_policy_invalid');
  const coordinateType = data.coordinateType === undefined ? 'wgs84' : data.coordinateType;
  if (!['wgs84', 'gcj02'].includes(coordinateType)) reject('scoring_location_policy_invalid');
  for (const key of ['name', 'address']) if (data[key] !== undefined && (typeof data[key] !== 'string' || [...data[key]].length > (key === 'name' ? 200 : 500))) reject('scoring_location_policy_invalid');
  return { enabled: true, latitude: data.latitude, longitude: data.longitude, radiusMeters: data.radiusMeters,
    coordinateType, name: (data.name || '').trim(), address: (data.address || '').trim() };
}
function visible(row, actor) {
  if (!actor || !actor.active) return false;
  if (actor.isSuper) return true;
  const policy = visibility(row.visibility_json);
  return !!actor.assignment && (policy.mode === 'all' || policy.assignmentIds.includes(actor.assignment.id)
    || policy.conditionGroups.some(group => Object.entries(VISIBILITY_DIMENSIONS).every(([key, dimension]) => !group[key].length || group[key].includes(actor.assignment[dimension[1]]))));
}
async function objects(connection, organizationId, activityId) {
  const [rows] = await connection.query('SELECT id,name,description,group_name,source_type,source_id FROM score_activity_objects WHERE org_id=? AND activity_id=? ORDER BY sort_order,id', [organizationId, activityId]);
  return rows.map(row => ({ id: row.id, objectId: row.id, targetKind: 'object', name: row.name, description: row.description, groupName: row.group_name, sourceType: row.source_type || 'custom', sourceId: row.source_id || '' }));
}
async function details(connection, organizationId, row) {
  return { targetKind: row.target_kind || 'person', visibility: visibility(row.visibility_json), locationPolicy: locationPolicy(row.location_policy_json), objects: row.target_kind === 'object' ? await objects(connection, organizationId, row.id) : [] };
}
async function prepare(connection, organizationId, existing, input, reference) {
  const kind = Object.hasOwn(input, 'targetKind') ? input.targetKind : existing?.target_kind || 'person';
  if (!['person', 'object'].includes(kind)) reject('scoring_object_invalid');
  if (existing && kind !== (existing.target_kind || 'person')) {
    const [refs] = await connection.query(`SELECT (SELECT COUNT(*) FROM rate_target_rules WHERE org_id=? AND activity_id=?) + (SELECT COUNT(*) FROM score_records WHERE org_id=? AND activity_id=?) + (SELECT COUNT(*) FROM result_publications WHERE org_id=? AND activity_id=?) + (SELECT COUNT(*) FROM score_objective_items WHERE org_id=? AND activity_id=?) AS count`, [organizationId, existing.id, organizationId, existing.id, organizationId, existing.id, organizationId, existing.id]);
    if (Number(refs[0].count)) reject('scoring_activity_kind_locked');
  }
  let visibilityInput = input.visibility;
  if (visibilityInput && typeof visibilityInput === 'object' && !Object.hasOwn(visibilityInput, 'conditionGroups') && existing) {
    visibilityInput = { ...visibilityInput, conditionGroups: visibility(existing.visibility_json).conditionGroups };
  }
  const policy = Object.hasOwn(input, 'visibility') ? visibility(visibilityInput) : visibility(existing?.visibility_json);
  if (Object.hasOwn(input, 'visibility') && policy.mode === 'specified') {
    const candidates = await require('../services/participants').listParticipants(organizationId, 'assignment', connection);
    const ids = new Set(candidates.map(row => row.assignment_id));
    if (policy.assignmentIds.some(id => !ids.has(id))) reject('scoring_visibility_invalid');
    for (const [key, [table]] of Object.entries(VISIBILITY_DIMENSIONS)) {
      const requested = [...new Set(policy.conditionGroups.flatMap(group => group[key]))];
      if (!requested.length) continue;
      const [rows] = await connection.query(`SELECT id FROM ${table} WHERE org_id=? AND id IN (?) FOR UPDATE`, [organizationId, requested]);
      if (rows.length !== requested.length) reject('scoring_visibility_invalid');
    }
  }
  const previous = existing ? await objects(connection, organizationId, existing.id) : [];
  let list = Object.hasOwn(input, 'objects') ? input.objects : previous;
  if (!Array.isArray(list) || list.length > 500 || (kind === 'person' && list.length) || (kind === 'object' && !list.length)) reject('scoring_object_invalid');
  const names = new Set(), ids = new Set(), sourceKeys = new Set(), priorById = new Map(previous.map(row => [row.id, row]));
  const normalized = [];
  let session;
  for (const item of list) {
    if (!item || typeof item.name !== 'string' || !item.name.trim() || [...item.name.trim()].length > 200
      || (item.description != null && (typeof item.description !== 'string' || [...item.description].length > 4000))
      || (item.groupName != null && (typeof item.groupName !== 'string' || [...item.groupName].length > 100))) reject('scoring_object_invalid');
    const id = item.id || generateId(), prior = priorById.get(item.id);
    let name = item.name.trim();
    const sourceType = Object.hasOwn(item, 'sourceType') ? item.sourceType : prior?.sourceType || 'custom';
    const sourceId = Object.hasOwn(item, 'sourceId') ? item.sourceId : prior?.sourceId || '';
    if ((item.id && !prior) || ids.has(id) || typeof sourceType !== 'string' || typeof sourceId !== 'string'
      || (prior && (sourceType !== prior.sourceType || sourceId !== prior.sourceId))) reject('scoring_object_invalid');
    if (sourceType === 'custom') {
      if (sourceId || names.has(name)) reject('scoring_object_invalid');
      names.add(name);
    } else {
      const sourceKey = sourceType + ':' + sourceId;
      if (sourceKeys.has(sourceKey)) reject('scoring_object_invalid');
      sourceKeys.add(sourceKey);
      if (prior) name = prior.name;
      else {
        if (!reference) throw authorizationError('authorization_forbidden');
        if (!session) session = await require('../../../core/services/authorizationSession').createAuthorizationSession(connection, reference, { lock: true });
        name = (await require('./scoringObjectRegistry').resolveSource(connection, organizationId, sourceType, sourceId, session)).name;
      }
    }
    ids.add(id);
    normalized.push({ id, name, description: item.description || '', groupName: item.groupName || '', sourceType, sourceId });
  }
  list = normalized;
  const remainingGroups = new Set(list.map(row => row.groupName));
  const removedGroups = [...new Set(previous.map(row => row.groupName))].filter(name => !remainingGroups.has(name));
  for (const groupName of removedGroups) {
    const [rules] = await connection.query(`SELECT c.id FROM rate_rule_clauses c JOIN rate_target_rules r ON r.org_id=c.org_id AND r.id=c.rule_id WHERE r.org_id=? AND r.activity_id=? AND c.scope_type='object_groups' AND JSON_CONTAINS(c.group_names,JSON_QUOTE(?)) LIMIT 1`, [organizationId, existing.id, groupName]);
    if (rules.length) reject('scoring_object_referenced');
    for (const kind of ['view', 'merit']) {
      const [clauses] = await connection.query(`SELECT c.id FROM pub_${kind}_rule_clauses c JOIN pub_${kind}_rules r ON r.org_id=c.org_id AND r.id=c.rule_id JOIN result_publications p ON p.org_id=r.org_id AND p.id=r.publication_id WHERE p.org_id=? AND p.activity_id=? AND c.scope_type='object_groups' AND JSON_CONTAINS(c.group_names,JSON_QUOTE(?)) LIMIT 1`, [organizationId, existing.id, groupName]);
      if (clauses.length) reject('scoring_object_referenced');
    }
  }
  const removed = previous.filter(row => !ids.has(row.id));
  for (const row of removed) {
    const [objectiveRefs] = await connection.query(
      `SELECT i.id FROM score_objective_items i
        WHERE i.org_id=? AND i.activity_id=? AND (JSON_CONTAINS(i.target_ids,JSON_QUOTE(?))
           OR EXISTS (SELECT 1 FROM score_objective_values v
             WHERE v.org_id=i.org_id AND v.activity_id=i.activity_id AND v.item_id=i.id AND v.target_id=?)) LIMIT 1`,
      [organizationId, existing.id, row.id, row.id]);
    if (objectiveRefs.length) reject('scoring_object_referenced');
    const [refs] = await connection.query('SELECT id FROM score_records WHERE org_id=? AND activity_id=? AND (target_subject_key=? OR target_id=?) LIMIT 1', [organizationId, existing.id, 'object:' + row.id, row.id]);
    if (refs.length) reject('scoring_object_referenced');
    const [rules] = await connection.query(`SELECT c.id FROM rate_rule_clauses c JOIN rate_target_rules r ON r.org_id=c.org_id AND r.id=c.rule_id WHERE r.org_id=? AND r.activity_id=? AND JSON_CONTAINS(c.object_ids,JSON_QUOTE(?)) LIMIT 1`, [organizationId, existing.id, row.id]);
    if (rules.length) reject('scoring_object_referenced');
    for (const kind of ['view', 'merit']) {
      const [clauses] = await connection.query(`SELECT c.id FROM pub_${kind}_rule_clauses c JOIN pub_${kind}_rules r ON r.org_id=c.org_id AND r.id=c.rule_id JOIN result_publications p ON p.org_id=r.org_id AND p.id=r.publication_id WHERE p.org_id=? AND p.activity_id=? AND JSON_CONTAINS(c.object_ids,JSON_QUOTE(?)) LIMIT 1`, [organizationId, existing.id, row.id]);
      if (clauses.length) reject('scoring_object_referenced');
    }
    const [designations] = await connection.query(`SELECT d.id FROM merit_list_designations d JOIN result_publications p ON p.org_id=d.org_id AND p.id=d.publication_id WHERE p.org_id=? AND p.activity_id=? AND d.target_object_id=? LIMIT 1`, [organizationId, existing.id, row.id]);
    if (designations.length) reject('scoring_object_referenced');
  }
  let locationInput = Object.hasOwn(input, 'locationPolicy') ? input.locationPolicy : existing?.location_policy_json;
  if (Object.hasOwn(input, 'locationPolicy') && locationInput && typeof locationInput === 'object' && existing) {
    const previousLocation = locationPolicy(existing.location_policy_json);
    const samePoint = previousLocation.enabled && locationInput.enabled && previousLocation.latitude === locationInput.latitude && previousLocation.longitude === locationInput.longitude
      && (!Object.hasOwn(locationInput, 'coordinateType') || locationInput.coordinateType === previousLocation.coordinateType);
    if (samePoint) {
      locationInput = { ...locationInput };
      for (const key of ['coordinateType', 'name', 'address']) if (!Object.hasOwn(locationInput, key)) locationInput[key] = previousLocation[key];
    }
  }
  return { kind, policy, list, removed, location: locationPolicy(locationInput) };
}
async function persist(connection, organizationId, activityId, prepared) {
  await connection.query('UPDATE score_activities SET target_kind=?,visibility_json=?,location_policy_json=? WHERE org_id=? AND id=?', [prepared.kind, JSON.stringify(prepared.policy), JSON.stringify(prepared.location), organizationId, activityId]);
  for (const row of prepared.removed) await connection.query('DELETE FROM score_activity_objects WHERE org_id=? AND activity_id=? AND id=?', [organizationId, activityId, row.id]);
  for (let i = 0; i < prepared.list.length; i++) {
    const row = prepared.list[i];
    await connection.query(`INSERT INTO score_activity_objects(id,org_id,activity_id,name,description,group_name,source_type,source_id,sort_order) VALUES(?,?,?,?,?,?,?,?,?) ON DUPLICATE KEY UPDATE name=VALUES(name),description=VALUES(description),group_name=VALUES(group_name),sort_order=VALUES(sort_order)`, [row.id, organizationId, activityId, row.name, row.description, row.groupName, row.sourceType, row.sourceId, i]);
  }
}
async function requireVisible(connection, organizationId, activityId, reference, { lock = true } = {}) {
  const actor = await require('../../../core/models/authorizationIdentity').loadActor(connection, reference, lock);
  const [rows] = await connection.query('SELECT * FROM score_activities WHERE org_id=? AND id=?', [organizationId, activityId]);
  if (!rows[0] || !visible(rows[0], actor)) throw authorizationError('authorization_forbidden');
  return rows[0];
}
module.exports = { locationPolicy, visibility, visible, objects, details, prepare, persist, requireVisible };
