'use strict';

const { authorizationError } = require('../../../core/services/authorizationError');
const { CATALOG } = require('../../../core/services/authorizationCatalog');

// 新对象类型在此登记来源及授权资源，不允许请求提供表名或列名。
// 只投影名称与稳定引用，业务正文、人员隐私和附件不随评分对象传播。
const PROVIDERS = Object.freeze({
  'hr.departments': { table: 'departments' },
  'hr.workGroups': { table: 'work_groups' },
  'hr.identities': { table: 'identities' },
  'hr.assignmentNatures': { table: 'assignment_natures' },
  'venue.resources': { table: 'venues', global: true, active: 's.is_active=1' },
  'scoring.activities': { table: 'score_activities' },
  'scoring.templates': { table: 'score_question_templates' },
  'audit.templates': { table: 'audit_flow_templates', active: 's.is_active=1' },
  'audit.stamps': { table: 'stamps' },
  'calendar.rules': { table: 'calendar_rules', active: 's.enabled=1' },
  'hr.directoryRules': { table: 'hr_contact_directory_rules', active: 's.enabled=1' },
  'venue.approvals': { table: 'venue_approval_flows', active: 's.is_active=1' },
  'venue.openRules': { table: 'venue_open_rules', global: true, active: 's.is_active=1' },
  'venue.activityRules': { table: 'venue_activity_rules', global: true, name: 'activity_name', active: 's.is_active=1' },
  'venue.purposes': { table: 'organization_venue_booking_purposes', name: 'text' },
  'authorization.schemes': { table: 'authorization_schemes', active: require('../../../core/models/authorizationRoleBackfill').activeRole('s') }
});

function invalid() { throw Object.assign(new Error('scoring_object_invalid'), { code: 'scoring_object_invalid' }); }
function provider(type) {
  if (typeof type !== 'string' || !Object.hasOwn(PROVIDERS, type)) invalid();
  return PROVIDERS[type];
}
function identifier(value) {
  if (typeof value !== 'string' || !/^[A-Za-z0-9_-]{1,64}$/.test(value)) invalid();
  return value;
}
function sourceQuery(type, organizationId) {
  const definition = provider(type);
  return { definition, where: [definition.global ? '1=1' : 's.org_id=?', definition.active || '1=1'], params: definition.global ? [] : [organizationId] };
}
function readable(session, type, organizationId, id) {
  const fields = CATALOG.get(type + '.read')?.fields || [];
  const nameField = type === 'venue.purposes' ? 'text' : type === 'venue.activityRules' ? 'activityName' : 'name';
  return session.check({ capability: type + '.read', resource: { id, type, organizationId }, requestedFields: fields.includes(nameField) ? [nameField] : [], businessAllowed: true, legacyAllowed: false }).allowed;
}
async function resolveSource(connection, organizationId, type, id, session) {
  identifier(id);
  const query = sourceQuery(type, organizationId);
  if (!session || !readable(session, type, organizationId, id)) throw authorizationError('authorization_forbidden');
  const [rows] = await connection.query(`SELECT s.id,s.${query.definition.name || 'name'} AS name FROM ${query.definition.table} s WHERE ${query.where.join(' AND ')} AND s.id=? FOR SHARE`, [...query.params, id]);
  if (!rows.length || !String(rows[0].name || '').trim()) invalid();
  return { sourceType: type, sourceId: id, name: rows[0].name };
}
async function candidates(reference, input) {
  if (!reference) throw authorizationError('authorization_forbidden');
  const pool = require('../../../config/db');
  const { createAuthorizationSession } = require('../../../core/services/authorizationSession');
  return pool.withTransaction(async connection => {
    const session = await createAuthorizationSession(connection, reference, { lock: true });
    const activityId = input.activityId ? identifier(input.activityId) : '';
    const allowed = (activityId ? ['update'] : ['create']).some(action => session.check({ capability: 'scoring.activities.' + action, resource: { id: activityId, type: 'scoring.activities', organizationId: reference.organizationId }, requestedFields: ['objects'], businessAllowed: true, legacyAllowed: false }).allowed);
    if (!allowed) throw authorizationError('authorization_forbidden');
    if (activityId) {
      const [rows] = await connection.query('SELECT id FROM score_activities WHERE org_id=? AND id=?', [reference.organizationId, activityId]);
      if (!rows.length) throw authorizationError('authorization_forbidden');
    }
    const types = Object.keys(PROVIDERS).filter(type => session.hasExplicitEntry(type + '.read'));
    if (!input.sourceType) return { types, items: [], hasMore: false, nextAfter: '' };
    const type = input.sourceType;
    const query = sourceQuery(type, reference.organizationId);
    if (!types.includes(type)) throw authorizationError('authorization_forbidden');
    const after = input.after ? identifier(input.after) : '';
    // 分页游标按扫描位置推进，权限过滤不能令后续可读项永久不可达。
    const [rows] = await connection.query(`SELECT s.id,s.${query.definition.name || 'name'} AS name FROM ${query.definition.table} s WHERE ${query.where.join(' AND ')} AND s.id>? ORDER BY s.id LIMIT 101`, [...query.params, after]);
    const scanned = rows.slice(0, 100);
    return { types, items: scanned.filter(row => row.name && readable(session, type, reference.organizationId, row.id)).map(row => ({ sourceType: type, sourceId: row.id, name: row.name })), hasMore: rows.length > 100, nextAfter: rows.length > 100 ? scanned[scanned.length - 1].id : '' };
  });
}
async function decorateTargets(connection, organizationId, rows) {
  const available = new Set();
  const groups = new Map();
  for (const row of rows) {
    const type = row.sourceType || 'custom';
    if (type === 'custom') continue;
    if (!groups.has(type)) groups.set(type, new Set());
    groups.get(type).add(row.sourceId);
  }
  for (const [type, ids] of groups) {
    if (!Object.hasOwn(PROVIDERS, type)) continue;
    const query = sourceQuery(type, organizationId);
    const [sources] = await connection.query(`SELECT s.id FROM ${query.definition.table} s WHERE ${query.where.join(' AND ')} AND s.id IN (?)`, [...query.params, [...ids]]);
    for (const source of sources) available.add(type + ':' + source.id);
  }
  return rows.map(row => ({ ...row, isAvailable: !row.sourceType || row.sourceType === 'custom' || available.has(row.sourceType + ':' + row.sourceId) }));
}

module.exports = { PROVIDERS, candidates, resolveSource, decorateTargets };
