'use strict';

const pool = require('../../config/db');
const { isDeepStrictEqual } = require('node:util');
const requestWork = require('../../utils/requestWork');
const { safeString } = require('../../utils/helpers');
const { createAuthorizationSession, createActorAuthorizationSession, trackAuthorizationBoundaries } = require('../services/authorizationSession');
const { authorizationError } = require('../services/authorizationError');
const { assignmentPredicate } = require('./identityNatureEligibility');
const { superAssignmentId } = require('../services/authorizationIdentityModel');

const READ_CAPABILITIES = ['hr.people.read', 'hr.profileReview.read'];
const WRITE_CAPABILITIES = ['hr.people.update', 'hr.profileReview.approve'];

// 统计与目录使用相同的任职行。统计只取授权和去重所需的键，不取姓名、学号和资料。
async function directoryRows(connection, organizationId, options, scopes) {
  const columns = options.peopleOverview ? 'h.id, h.org_id, m.person_id, m.status AS membership_status'
    : `h.*, m.id AS membership_id, m.person_id, m.status AS membership_status,
       m.created_at AS joined_at, CASE WHEN m.status='left' THEN m.updated_at ELSE NULL END AS left_at`;
  const [rows] = await connection.query(`WITH c AS (
    SELECT ${columns},
      a.id AS assignment_id, a.assignment_kind, a.department_id AS assignment_department_id,
      a.identity_id AS assignment_identity_id, a.work_group_id AS assignment_work_group_id,
      d.name AS assignment_department_name, i.name AS assignment_identity_name,
      w.name AS assignment_work_group_name, n.name AS assignment_nature_name,
      CASE WHEN ${assignmentPredicate('a')} THEN 1 ELSE 0 END AS assignment_configured,
      CASE WHEN a.id IS NOT NULL AND m.status='active' AND a.status='active'
        AND d.id IS NOT NULL AND i.id IS NOT NULL AND n.id IS NOT NULL
        AND (a.work_group_id IS NULL OR a.work_group_id='' OR w.id IS NOT NULL) THEN 1 ELSE 0 END AS assignment_valid
    FROM hr_info h JOIN organization_memberships m ON m.legacy_hr_id=h.id AND m.org_id=h.org_id
    LEFT JOIN membership_assignments a ON a.membership_id=m.id AND a.org_id=m.org_id
      AND ((m.status='active' AND a.status='active') OR (m.status='left' AND a.status='revoked'
        AND a.revoked_by_departure_id=m.departure_batch_id))
    LEFT JOIN departments d ON d.id=a.department_id AND d.org_id=a.org_id
    LEFT JOIN identities i ON i.id=a.identity_id AND i.org_id=a.org_id
    LEFT JOIN work_groups w ON w.id=a.work_group_id AND w.org_id=a.org_id AND w.department_id=a.department_id
    LEFT JOIN assignment_natures n ON n.id=a.assignment_kind COLLATE utf8mb4_unicode_ci
      AND n.org_id=a.org_id COLLATE utf8mb4_unicode_ci
    WHERE h.org_id=? AND m.status IN ('active','left')
      ${options.hrId ? 'AND h.id=?' : ''} ${options.personId ? 'AND m.person_id=?' : ''}
  ) SELECT c.* FROM c WHERE (${scopes.map(scope => '(' + scope.sql + ')').join(' OR ')})
    ${options.peopleOverview ? '' : 'ORDER BY c.name,c.id,c.assignment_id'}`,
  [organizationId, ...(options.hrId ? [options.hrId] : []), ...(options.personId ? [options.personId] : []),
    ...scopes.flatMap(scope => scope.params)]);
  return rows;
}

// 每个候选行是一条真实岗位；范围条件不能跨岗位拼接，返回前再按人合并。
async function directoryForSession(connection, session, organizationId, options = {}, admin = false) {
  if (session.mode !== 'enforced') throw authorizationError('authorization_forbidden');
  const capabilities = options.capabilities || READ_CAPABILITIES;
  if (capabilities.some(key => !READ_CAPABILITIES.concat(WRITE_CAPABILITIES, ['hr.people.export', 'hr.people.delete']).includes(key))) throw authorizationError('authorization_forbidden');
  const resourceType = capability => capability.slice(0, capability.lastIndexOf('.'));
  const scopes = capabilities.map(capability => session.queryScope({ resourceType: resourceType(capability),
    organization: 'c.org_id', id: 'c.id', ownerPersonId: 'c.person_id', assignmentValid: 'c.assignment_valid',
    assignmentConfigured: 'c.assignment_configured',
    dimensions: { natureId: 'c.assignment_kind', departmentId: 'c.assignment_department_id',
      identityCategoryId: 'c.assignment_identity_id', workGroupId: 'c.assignment_work_group_id' } }, capability));
  const rows = await directoryRows(connection, organizationId, options, scopes);
    const members = new Map();
    for (const row of rows) {
      const assignment = row.assignment_id ? { id: row.assignment_id, organizationId,
        personId: row.person_id, active: row.assignment_valid === 1, natureId: row.assignment_kind,
        configurationStatus: row.assignment_configured === 1 ? 'ready' : 'pending',
        departmentId: row.assignment_department_id, identityCategoryId: row.assignment_identity_id,
        workGroupId: row.assignment_work_group_id || null } : null;
      const decisions = capabilities.map(capability => session.check({ capability,
        resource: { id: row.id, type: resourceType(capability), organizationId,
          ownerPersonId: row.person_id, assignment }, requestedFields: options.requestedFields || [], businessAllowed: true }));
      const allowed = decisions.filter(decision => decision.allowed);
      if (!allowed.length) continue;
      if (options.peopleOverview) {
        addOverviewMember(members, row, allowed.some(item => item.fields.includes('membershipStatus')),
          allowed.some(item => item.fields.includes('assignments')));
        continue;
      }
      let member = members.get(row.id);
      if (!member) {
        member = { row, fields: new Set(), writableFields: new Set(), reviewFields: new Set(), reviewGrants: [], assignments: [],
          revision: session.revision, admin };
        members.set(row.id, member);
      }
      for (const decision of allowed) decision.fields.forEach(field => member.fields.add(field));
      for (const [capability, destination] of [['hr.people.update', member.writableFields], ['hr.profileReview.approve', member.reviewFields]]) {
        // 资料保存只接受在职成员。任职状态本身可以不向调用方展示。
        if (capability === 'hr.people.update' && row.membership_status !== 'active') continue;
        const action = session.check({ capability, resource: { id: row.id, type: resourceType(capability),
          organizationId, ownerPersonId: row.person_id, assignment }, businessAllowed: true });
        if (action.allowed) action.fields.forEach(field => destination.add(field));
        if (action.allowed && capability === 'hr.profileReview.approve') member.reviewGrants.push(new Set(action.fields));
      }
      if (assignment && allowed.some(decision => decision.fields.includes('assignments'))) {
        member.assignments.push({ assignmentId: assignment.id, assignmentNature: row.assignment_kind,
          configurationStatus: assignment.configurationStatus,
          assignmentNatureLabel: row.assignment_nature_name || '', departmentId: assignment.departmentId,
          department: row.assignment_department_name || '', identityCategoryId: assignment.identityCategoryId,
          identityCategoryName: row.assignment_identity_name || '', workGroupId: assignment.workGroupId || '',
          workGroup: row.assignment_work_group_name || '', historical: row.membership_status === 'left',
          assignmentLabel: [row.assignment_identity_name, row.assignment_department_name, row.assignment_work_group_name].filter(Boolean).join(' · ') });
      }
    }
  return { members, revision: session.revision };
}

async function directory(reference, options = {}) {
  const run = async connection => {
    const session = await createAuthorizationSession(connection, reference, { lock: true, profileFields: true });
    if (options.capabilities?.includes('hr.people.export') && !session.hasExplicitEntry('hr.people.export')) {
      throw authorizationError('authorization_forbidden');
    }
    if (options.peopleOverview) {
      if (!READ_CAPABILITIES.some(capability => session.hasExplicitEntry(capability))) throw authorizationError('authorization_forbidden');
      return directoryForSession(connection, session, reference.organizationId, options);
    }
    const [[currentSession]] = await connection.query('SELECT role FROM auth_sessions WHERE id=? AND account_id=? AND context_id=? AND organization_id=?',
      [reference.sessionId, reference.accountId, reference.contextId, reference.organizationId]);
    return directoryForSession(connection, session, reference.organizationId, options, currentSession?.role === 'admin');
  };
  return options.connection ? run(options.connection) : pool.withTransaction(run);
}

function visibleMemberFields(member) {
  const { row, fields, assignments } = member;
  const result = { id: row.id };
  if (fields.has('name')) result.name = row.name || '';
  // 人事专用入口只返回当前操作及记录范围已允许的学号。
  if (fields.has('studentId')) result.studentId = row.student_id || '';
  if (fields.has('membershipStatus')) Object.assign(result, { membershipStatus: row.membership_status,
    joinedAt: row.joined_at, leftAt: row.left_at });
  if (fields.has('assignments')) result.assignments = assignments;
  return result;
}

function basics(member) {
  const result = visibleMemberFields(member);
  const { assignments } = result;
  if (assignments) Object.assign(result, { assignmentCount: assignments.length,
    assignmentNatures: [...new Set(assignments.map(item => item.assignmentNature).filter(Boolean))],
    departments: [...new Set(assignments.map(item => item.department).filter(Boolean))],
    identities: [...new Set(assignments.map(item => item.identityCategoryName).filter(Boolean))],
    workGroups: [...new Set(assignments.map(item => item.workGroup).filter(Boolean))] });
  return result;
}

async function directoryUnchanged(reference, revision, exporting) {
  return pool.withTransaction(async connection => {
    const session = await createAuthorizationSession(connection, reference, { lock: true, profileFields: exporting });
    if (session.mode !== 'enforced' || (exporting && !session.hasExplicitEntry('hr.people.export'))) {
      throw authorizationError('authorization_forbidden');
    }
    return session.revision === revision;
  });
}

// 部门改名等操作也会更新整个组织的授权版本。只读结果必须按新权限重新组装，不能沿用旧行、字段或文件。
async function readDirectory(reference, options, build) {
  const exporting = options.capabilities?.includes('hr.people.export') === true;
  for (let attempt = 0; attempt < 2; attempt++) {
    if (attempt) requestWork.getState()?.memo.clear();
    const access = await directory(reference, options);
    if (options.hrId && !access.members.has(options.hrId)) throw authorizationError('authorization_forbidden');
    const result = await build(access);
    if (await directoryUnchanged(reference, access.revision, exporting)) return result;
  }
  throw authorizationError('authorization_conflict');
}

// 仅在本次请求中按自然人合并。每条任职单独裁剪后再去重，不能把不同任职的可见范围相互补齐。
function addOverviewMember(members, row, showStatus, showAssignments) {
  if (!row.person_id) throw authorizationError('authorization_conflict');
  let member = members.get(row.person_id);
  if (!member) {
    member = { membershipStatus: '', assignments: new Map() };
    members.set(row.person_id, member);
  }
  if (showStatus) member.membershipStatus = row.membership_status;
  if (!showAssignments || !row.assignment_id) return;
  const assignment = {
    department: row.assignment_department_name || '',
    identity: row.assignment_identity_name || '',
    workGroup: row.assignment_work_group_name || ''
  };
  if (assignment.department || assignment.identity || assignment.workGroup) {
    member.assignments.set(JSON.stringify(assignment), assignment);
  }
}

function overviewGroups({ members }) {
  const groups = new Map();
  for (const { membershipStatus, assignments } of members.values()) {
    const keys = [...assignments.keys()].sort();
    const key = JSON.stringify([membershipStatus, keys]);
    const group = groups.get(key);
    if (group) group.count++;
    else groups.set(key, { count: 1, membershipStatus, assignments: keys.map(item => assignments.get(item)) });
  }
  return [...groups.keys()].sort().map(key => groups.get(key));
}

async function organizationPeopleOverview(reference, organizationId) {
  const options = { peopleOverview: true };
  if (reference) {
    if (reference.organizationId !== organizationId) throw authorizationError('authorization_forbidden');
    return readDirectory(reference, options, overviewGroups);
  }
  // 旧管理员已通过成员目录读权限检查，范围仅限当前组织。
  const rows = await directoryRows(pool, organizationId, options, [{ sql: 'c.org_id=?', params: [organizationId] }]);
  const members = new Map();
  for (const row of rows) addOverviewMember(members, row, true, true);
  return overviewGroups({ members });
}

async function prepareWrite(connection, reference, organizationId) {
  if (!reference) {
    await require('./authorizationBusinessRoute').requireLegacyWrite(connection, organizationId);
    return async () => {};
  }
  if (reference.organizationId !== organizationId) throw authorizationError('authorization_forbidden');
  const session = await createAuthorizationSession(connection, reference, { lock: true, profileFields: true });
  if (session.mode !== 'enforced') throw authorizationError('authorization_forbidden');
  return async (hrId, capability, fields) => {
    const result = await directory(reference, { connection, hrId, capabilities: [capability], requestedFields: fields });
    if (!result.members.has(hrId)) throw authorizationError('authorization_forbidden');
    return result.members.get(hrId);
  };
}

async function createMember(connection, reference, organizationId) {
  if (!reference) return require('./authorizationBusinessRoute').requireLegacyWrite(connection, organizationId);
  if (reference.organizationId !== organizationId) throw authorizationError('authorization_forbidden');
  const session = await createAuthorizationSession(connection, reference, { lock: true });
  const decision = session.check({ capability: 'hr.people.create', resource: { type: 'hr.people', organizationId },
    requestedFields: ['name', 'studentId'], businessAllowed: true });
  if (!decision.allowed || session.mode !== 'enforced') throw authorizationError('authorization_forbidden');
}

async function deletionActor(reference, organizationId, hrId, connection) {
  if (!hrId || reference.organizationId !== organizationId) throw authorizationError('authorization_forbidden');
  const access = await directory(reference, { hrId, capabilities: ['hr.people.delete'], connection });
  const member = access.members.get(hrId);
  if (!member) throw authorizationError('authorization_forbidden');
  return { personId: reference.personId, contextId: reference.contextId, organizationId,
    businessDeletionAuthorized: true, adminLevel: member.admin ? 'admin' : '', hideProtectedIdentity: !member.admin };
}

async function globalDeletionActor(reference, organizationId, target, connection) {
  const run = async db => {
    if (reference.organizationId !== organizationId) throw authorizationError('authorization_forbidden');
    const actor = await require('./authorizationIdentity').loadActor(db, reference, true);
    const session = await createAuthorizationSession(db, reference, { lock: true });
    if (!actor?.isSuper || session.mode !== 'enforced' || !session.check({ capability: 'auth.persons.delete',
      resource: { type: 'auth.persons', organizationId }, businessAllowed: true }).allowed) throw authorizationError('authorization_forbidden');
    const [members] = await db.query(`SELECT id FROM organization_memberships WHERE org_id=? AND status IN ('active','left')
      AND (?='' OR person_id=?) AND (?='' OR legacy_hr_id=?) FOR UPDATE`,
    [organizationId, target.personId || '', target.personId || '', target.hrId || '', target.hrId || '']);
    if ((!target.personId && !target.hrId) || members.length !== 1) throw authorizationError('authorization_forbidden');
    return { personId: actor.personId, contextId: actor.contextId, organizationId, adminLevel: 'super_admin' };
  };
  return connection ? run(connection) : pool.withTransaction(run);
}

async function reviewTodos(reference, organizationId, contextId) {
  return pool.withTransaction(async connection => {
    const actor = await require('./authorizationIdentity').loadMessageActor(connection, reference, contextId);
    const state = await require('./authorization').read(connection, organizationId, false, actor?.unifiedAuthorization === true);
    if (state.mode === 'shadow') return null;
    if (state.mode !== 'enforced' || !actor || actor.organizationId !== organizationId) throw authorizationError('authorization_forbidden');
    const catalog = await require('./authorizationProfileFields').catalog(connection, organizationId, require('../services/authorizationCatalog').CATALOG);
    const { preparePolicies, evaluate } = require('../services/authorizationPolicy');
    const prepared = preparePolicies(state.rules.map(rule => rule.policy), catalog);
    const now = Date.now();
    trackAuthorizationBoundaries(state.rules, now);
    const [rows] = await connection.query(`SELECT r.id,r.hr_id,h.name,r.requested_at,r.updated_at,m.person_id,
      a.id AS assignment_id,a.assignment_kind,a.department_id,a.identity_id,a.work_group_id,
      CASE WHEN ${assignmentPredicate('a')} THEN 1 ELSE 0 END AS assignment_configured,
      CASE WHEN a.status='active' AND d.id IS NOT NULL AND i.id IS NOT NULL AND n.id IS NOT NULL
        AND (a.work_group_id IS NULL OR a.work_group_id='' OR w.id IS NOT NULL) THEN 1 ELSE 0 END AS valid_assignment
      FROM hr_profile_records r JOIN hr_info h ON h.id=r.hr_id AND h.org_id=r.org_id
      JOIN organization_memberships m ON m.legacy_hr_id=h.id AND m.org_id=h.org_id AND m.status='active'
      LEFT JOIN membership_assignments a ON a.membership_id=m.id AND a.org_id=m.org_id AND a.status='active'
      LEFT JOIN departments d ON d.id=a.department_id AND d.org_id=a.org_id
      LEFT JOIN identities i ON i.id=a.identity_id AND i.org_id=a.org_id
      LEFT JOIN assignment_natures n ON n.id=a.assignment_kind COLLATE utf8mb4_unicode_ci AND n.org_id=a.org_id COLLATE utf8mb4_unicode_ci
      LEFT JOIN work_groups w ON w.id=a.work_group_id AND w.department_id=a.department_id AND w.org_id=a.org_id
      WHERE r.org_id=? AND r.audit_status='pending'`, [organizationId]);
    const [values] = await connection.query(`SELECT v.record_id,v.field_id FROM hr_profile_record_values v
      JOIN hr_profile_records r ON r.id=v.record_id AND r.org_id=v.org_id
      WHERE v.org_id=? AND v.is_pending=1 AND r.audit_status='pending'`, [organizationId]);
    const pendingFields = new Map();
    for (const value of values) {
      if (!pendingFields.has(value.record_id)) pendingFields.set(value.record_id, []);
      pendingFields.get(value.record_id).push('profile:' + value.field_id);
    }
    const result = new Map();
    for (const row of rows) {
      const requestedFields = pendingFields.get(row.id);
      if (!requestedFields?.length) continue;
      const resource = { id: row.hr_id, type: 'hr.profileReview', organizationId, ownerPersonId: row.person_id,
        assignment: row.assignment_id ? { id: row.assignment_id, organizationId, personId: row.person_id,
          configurationStatus: row.assignment_configured === 1 ? 'ready' : 'pending',
          active: row.valid_assignment === 1, natureId: row.assignment_kind, departmentId: row.department_id,
          identityCategoryId: row.identity_id, workGroupId: row.work_group_id || null } : null };
      const check = (action, fields) => evaluate({ actor, resource, capability: 'hr.profileReview.' + action,
        requestedFields: fields, catalog, prepared, now, businessAllowed: true }).allowed;
      if (check('read', ['name', ...requestedFields]) && check('approve', requestedFields)) result.set(row.id, row);
    }
    return [...result.values()];
  });
}

async function profileSnapshotUnchanged(connection, organizationId, snapshotId, fields) {
  await require('../services/dictionaryUsage').lockOrganizationDictionaryWrites(organizationId, connection);
  const [[snapshot]] = await connection.query('SELECT id FROM org_hr_profile_template_snapshots WHERE org_id=? FOR UPDATE', [organizationId]);
  if (snapshot?.id !== snapshotId) return false;
  const [current] = await connection.query('SELECT * FROM org_hr_profile_template_snapshot_fields WHERE snapshot_id=? AND is_active=1 ORDER BY sort_order FOR UPDATE', [snapshotId]);
  // 排序值相同的字段在两次查询中可能次序不同，按编号比较，仍核对排序值及所有定义。
  const previous = new Map(fields.map(field => [field.id, field]));
  return current.length === previous.size && current.every(field => isDeepStrictEqual(field, previous.get(field.id)));
}

async function importAccess(reference, capability, connection) {
  const run = async db => {
    const session = await createAuthorizationSession(db, reference, { lock: true });
    const type = capability.slice(0, capability.lastIndexOf('.'));
    const check = (key, resourceType) => session.check({ capability: key,
      resource: { type: resourceType, organizationId: reference.organizationId }, businessAllowed: true });
    if (session.mode !== 'enforced' || !check(capability, type).allowed) throw authorizationError('authorization_forbidden');
    const keys = [];
    for (const [key, resourceType] of [['hr.departments', 'hr.departments'], ['hr.identities', 'hr.identities'], ['hr.work_groups', 'hr.workGroups']]) {
      if (check(resourceType + '.create', resourceType).allowed) keys.push(key);
    }
    if (check('hr.assignmentNatures.create', 'hr.assignmentNatures').allowed) keys.push('hr.assignment_natures');
    return { effective: { keys }, revision: session.revision };
  };
  return connection ? run(connection) : pool.withTransaction(run);
}

async function templateAccess(reference, capabilities, connection, templateId = '') {
  const run = async db => {
    const session = await createAuthorizationSession(db, reference, { lock: true });
    const allowed = capabilities.filter(capability => session.check({ capability,
      resource: { id: templateId, type: capability.slice(0, capability.lastIndexOf('.')), organizationId: reference.organizationId }, businessAllowed: true }).allowed);
    if (session.mode !== 'enforced' || !allowed.length) throw authorizationError('authorization_forbidden');
    if (session.unifiedIdentity && !session.isSuper && templateId
      && allowed.some(capability => ['hr.profileTemplates.update', 'hr.profileTemplates.delete'].includes(capability))) {
      const [links] = await db.query(`SELECT org_id FROM authorization_shared_template_organizations
        WHERE org_id=? AND template_id=? FOR SHARE`, [reference.organizationId, templateId]);
      if (!links.length) {
        const [snapshots] = await db.query('SELECT id FROM org_hr_profile_template_snapshots WHERE org_id=? AND source_template_id=? FOR SHARE',
          [reference.organizationId, templateId]);
        if (!snapshots.length) throw authorizationError('authorization_forbidden');
      }
    }
    const effective = { permissions: {} };
    for (const [legacy, capability] of [['hr.profile_templates.manage', 'hr.profileTemplates.update'], ['hr.profile_templates.select', 'hr.profileSelection.update']]) {
      effective.permissions[legacy] = session.check({ capability,
        resource: { type: capability.slice(0, capability.lastIndexOf('.')), organizationId: reference.organizationId }, businessAllowed: true }).allowed;
    }
    return { orgId: reference.organizationId, admin: { id: reference.personId,
      templateOrganizationId: session.unifiedIdentity ? reference.organizationId : '' }, effective };
  };
  return connection ? run(connection) : pool.withTransaction(run);
}

async function governanceDirectory(reference, requestedOrganizationId) {
  if (requestedOrganizationId && requestedOrganizationId !== reference.organizationId) throw authorizationError('authorization_forbidden');
  return pool.withTransaction(async connection => {
    const session = await createAuthorizationSession(connection, reference, { lock: true, profileFields: true });
    const currentActor = await require('./authorizationIdentity').loadActor(connection, reference, true);
    if (session.mode !== 'enforced') throw authorizationError('authorization_forbidden');
    const access = await directory(reference, { connection });
    const source = await require('./personIdentityOverview').listGovernanceDirectory([reference.organizationId], connection);
    const accountGovernance = require('./accountGovernanceAuthorization');
    const accountTargets = currentActor?.unifiedAuthorization === true
      ? await accountGovernance.targetDirectory(connection, reference.organizationId, [...new Set(source.memberships.map(item => item.person_id))])
      : null;
    const rows = [];
    const totals = { total: 0, verified: 0, pendingVerification: 0, frozen: 0, recoveryRequired: 0 };
    for (const item of source.memberships) {
      const resource = { id: item.account_id || item.person_id, type: 'auth.accounts', organizationId: reference.organizationId,
        ownerPersonId: item.person_id };
      const target = { personId: item.person_id, accountId: item.account_id || undefined };
      const record = accountTargets?.get(item.person_id);
      const accountOperations = accountTargets ? accountGovernance.accountOperations(session, currentActor, target, record) : null;
      const authRead = accountOperations ? accountOperations.read
        : session.check({ capability: 'auth.accounts.read', resource, businessAllowed: true }).allowed;
      const authWrite = item.membership_status === 'active' && (accountOperations
        ? Object.entries(accountOperations).some(([action, allowed]) => action !== 'read' && allowed)
        : currentActor?.role === 'admin' && session.check({ capability: 'auth.accounts.update', resource, businessAllowed: true }).allowed);
      // 单项操作可进入成员详情，但不能据此向旧客户端声明拥有完整账号管理权。
      const canGlobalAccountManage = authWrite && (!accountOperations ||
        (session.hasExplicitEntry('auth.accounts.update') &&
          accountGovernance.targetAllowed(session, 'auth.accounts.update', currentActor, target, record)));
      const governanceResource = { organizationId: reference.organizationId, ownerPersonId: item.person_id };
      const identityResource = { ...governanceResource, type: 'auth.identity' };
      const recoveryResource = { ...governanceResource, type: 'auth.recovery' };
      const allowed = (capability, resource) => accountTargets
        ? accountGovernance.targetAllowed(session, capability, currentActor, target, record)
        : session.check({ capability, resource, businessAllowed: true }).allowed;
      const identityRead = allowed('auth.identity.read', identityResource);
      const recoveryRead = allowed('auth.recovery.read', recoveryResource);
      const canVerifyIdentity = item.membership_status === 'active' && allowed('auth.identity.verify', identityResource);
      const canRecoverAccount = item.membership_status === 'active' && (allowed('auth.recovery.update', recoveryResource)
        || accountOperations?.approveRecovery || accountOperations?.manageRecoveryCode);
      const showIdentity = identityRead || canVerifyIdentity;
      const showRecovery = recoveryRead || canRecoverAccount;
      const member = access.members.get(item.id);
      if (!member && !authRead && !showIdentity && !showRecovery && !authWrite) continue;
      const result = member ? basics(member) : { id: item.id, name: item.name, membershipStatus: item.membership_status };
      Object.assign(result, { hrId: item.id, organizationId: reference.organizationId, organizationName: item.organization_name,
        canGlobalAccountManage, canVerifyIdentity, canRecoverAccount });
      if (accountOperations) result.accountOperations = accountOperations;
      if (authRead || authWrite || showIdentity || showRecovery) {
        const status = ['verified','frozen','recovery_required'].includes(item.account_status) ? item.account_status : 'pending_verification';
        Object.assign(result, { personId: item.person_id, membershipId: item.membership_id, accountId: item.account_id || '',
          auth: { status } });
        const showSecurity = authRead || (authWrite && !accountOperations);
        // 单独解绑只需确认当前是否已绑定，不能据此显示历史绑定、会话或其他凭据。
        if (showSecurity || (authWrite && accountOperations?.unbindWechat && item.account_id)) {
          result.wxBindStatus = item.has_active_binding ? 'bound' : 'unbound';
        }
        if (!showSecurity && authWrite && accountOperations?.revokePassphrase && item.account_id) {
          result.auth.hasPassphrase = Boolean(item.has_passphrase);
        }
        if (showSecurity) Object.assign(result, {
          auth: { ...result.auth, hasActiveBinding: Boolean(item.has_active_binding), hasBindingHistory: Boolean(item.has_binding_history),
            hasRecoveryCode: Boolean(item.has_recovery_code), hasPassphrase: Boolean(item.has_passphrase),
            activeSessionCount: Number(item.active_session_count || 0), verifiedAt: item.verified_at, recoveryRequiredAt: item.recovery_required_at }
        });
        if (showIdentity) Object.assign(result.auth, { pendingClaimId: item.pending_claim_id || '',
          hasPendingClaim: Boolean(item.has_pending_claim), hasActiveClaimCode: Boolean(item.has_active_claim_code),
          hasActiveInvite: Boolean(item.has_active_invite) });
        if (showRecovery) Object.assign(result.auth, { pendingRecoveryId: item.pending_recovery_id || '',
          hasRecoveryCode: Boolean(item.has_recovery_code) });
        totals[{ verified: 'verified', frozen: 'frozen', recovery_required: 'recoveryRequired', pending_verification: 'pendingVerification' }[status]]++;
      }
      rows.push(result);
    }
    totals.total = rows.length;
    return { status: 'success', rows, capabilities: { canGlobalAccountManage: rows.some(row => row.canGlobalAccountManage),
      canVerifyIdentity: rows.some(row => row.canVerifyIdentity), canRecoverAccount: rows.some(row => row.canRecoverAccount) },
      totals, organizations: [reference.organizationId] };
  });
}

async function managementActorContexts(connection, reference, currentSession) {
  const current = currentSession.actor;
  if (!current) return [];
  if (!currentSession.unifiedIdentity) {
    return [{ organizationId: reference.organizationId, actor: current, session: currentSession }];
  }
  if (current.isSuper) {
    const [organizations] = await connection.query('SELECT id FROM organizations ORDER BY created_at DESC, name ASC');
    return Promise.all(organizations.map(async organization => {
      const organizationId = safeString(organization.id);
      const actor = { ...current, organizationId,
        assignment: { id: superAssignmentId(current.adminGrantId, organizationId), organizationId,
          personId: current.personId, active: true, systemRole: 'super_admin' } };
      return { organizationId, actor,
        session: await createActorAuthorizationSession(connection, actor, { profileFields: true }) };
    }));
  }
  const contexts = await require('./unifiedIdentity').listContexts(reference.accountId, connection);
  const assignmentIds = contexts.filter(item => item.identityType === 'assignment' && item.assignmentId)
    .map(item => item.assignmentId);
  const grantsByAssignment = new Map();
  if (assignmentIds.length) {
    const [linked] = await connection.query(`SELECT l.assignment_id, l.admin_grant_id
      FROM authorization_identity_assignment_links l
      JOIN membership_assignments a ON a.id=l.assignment_id AND a.org_id=l.org_id AND a.status='active'
      JOIN organization_memberships m ON m.id=a.membership_id AND m.org_id=a.org_id AND m.status='active'
      JOIN admin_grants g ON g.id=l.admin_grant_id AND g.org_id=l.org_id AND g.person_id=m.person_id
        AND g.admin_level='admin' AND g.status='active'
      WHERE m.person_id=? AND l.assignment_id IN (?)`, [current.personId, assignmentIds]);
    for (const row of linked) {
      const key = safeString(row.assignment_id);
      const ids = grantsByAssignment.get(key) || [];
      ids.push(safeString(row.admin_grant_id));
      grantsByAssignment.set(key, ids);
    }
  }
  return Promise.all(contexts.filter(item => item.identityType === 'assignment' && item.assignmentId
    && item.role === 'user').map(async context => {
    const organizationId = safeString(context.organizationId);
    const actor = {
      accountId: current.accountId, personId: current.personId, sessionId: current.sessionId,
      contextId: safeString(context.contextId), organizationId, role: 'user', active: true,
      assignment: { id: safeString(context.assignmentId), organizationId, personId: current.personId,
        active: true, natureId: safeString(context.assignmentNature),
        departmentId: safeString(context.departmentId), identityCategoryId: safeString(context.identityCategoryId),
        workGroupId: safeString(context.workGroupId) || null, assignmentConfigured: true },
      adminGrantId: null, isSuper: false, unifiedAuthorization: true,
      legacyAdminGrantIds: grantsByAssignment.get(safeString(context.assignmentId)) || []
    };
    return { organizationId, actor,
      session: await createActorAuthorizationSession(connection, actor, { profileFields: true }) };
  }));
}

function mergeMemberAccess(target, source) {
  if (!target) {
    return { ...source, fields: new Set(source.fields), writableFields: new Set(source.writableFields),
      reviewFields: new Set(source.reviewFields), reviewGrants: source.reviewGrants.map(fields => new Set(fields)),
      assignments: source.assignments.map(item => ({ ...item })), admin: source.admin };
  }
  source.fields.forEach(field => target.fields.add(field));
  source.writableFields.forEach(field => target.writableFields.add(field));
  source.reviewFields.forEach(field => target.reviewFields.add(field));
  source.reviewGrants.forEach(fields => target.reviewGrants.push(new Set(fields)));
  const assignmentMap = new Map(target.assignments.map(item => [item.assignmentId, item]));
  source.assignments.forEach(item => {
    if (!assignmentMap.has(item.assignmentId)) assignmentMap.set(item.assignmentId, { ...item });
  });
  target.assignments = [...assignmentMap.values()];
  target.admin = target.admin || source.admin;
  return target;
}

function publicDictionariesByOrganization(dictionaries) {
  const result = new Map();
  for (const [kind, rows] of Object.entries(dictionaries)) {
    for (const row of rows) {
      const organizationId = safeString(row.org_id);
      if (!organizationId) continue;
      const current = result.get(organizationId) || {
        departments: [], identities: [], workGroups: [], assignmentNatures: []
      };
      current[kind].push({ id: safeString(row.id), name: safeString(row.name),
        ...(kind === 'identities' ? { natureIds: Array.isArray(row.natureIds) ? row.natureIds : [] } : {}),
        ...(kind === 'workGroups' ? { departmentId: safeString(row.department_id) } : {}) });
      result.set(organizationId, current);
    }
  }
  return result;
}

function mergeAssignmentDecision(assignment, member, organizationId, sessions) {
  const active = member.row.membership_status === 'active';
  const decisions = sessions.map(session => {
    const resource = { id: assignment.assignmentId, type: 'hr.assignments', organizationId,
      ownerPersonId: member.row.person_id, assignment: {
        id: assignment.assignmentId, organizationId, personId: member.row.person_id, active,
        natureId: assignment.assignmentNature, departmentId: assignment.departmentId,
        configurationStatus: assignment.configurationStatus,
        identityCategoryId: assignment.identityCategoryId, workGroupId: assignment.workGroupId || null
      } };
    return {
      update: session.check({ capability: 'hr.assignments.update', resource, businessAllowed: active }),
      remove: session.check({ capability: 'hr.assignments.delete', resource, businessAllowed: active })
    };
  });
  const writableFields = [...new Set(decisions.flatMap(item => item.update.allowed ? item.update.fields : []))];
  return { ...assignment, id: assignment.assignmentId, assignmentKind: assignment.assignmentNature,
    identityId: assignment.identityCategoryId, identity: assignment.identityCategoryName,
    canEdit: decisions.some(item => item.update.allowed), writableFields,
    canDelete: decisions.some(item => item.remove.allowed) };
}

// 详情汇总多个组织的可读岗位，任职写入只使用当前会话。保留可读行，按钮与可改字段取交集。
function assignmentActions(assignment, access, organizationId, writer) {
  const visible = mergeAssignmentDecision(assignment, access.member, organizationId, access.sessions);
  if (!writer) return { ...visible, canEdit: false, canDelete: false, writableFields: [] };
  const current = mergeAssignmentDecision(assignment, access.member, organizationId, [writer]);
  const writableFields = visible.writableFields.filter(field => current.writableFields.includes(field));
  return { ...visible, writableFields, canEdit: visible.canEdit && current.canEdit && writableFields.length > 0,
    canDelete: visible.canDelete && current.canDelete };
}

function organizationCanEditAssignments(access, organizationId) {
  if (access.canCreate) return true;
  return access.member.assignments.some(assignment => {
    const decision = mergeAssignmentDecision(assignment, access.member, organizationId, access.sessions);
    return decision.canEdit || decision.canDelete;
  });
}

function grantAllowed(sessions, grant, action, organizationId) {
  return sessions.some(session => session.check({ capability: 'system.adminAccounts.' + action,
    resource: { id: grant?.legacy_admin_id || '', type: 'system.adminAccounts', organizationId },
    businessAllowed: true }).allowed);
}

async function personIdentities(reference, hrId) {
  return pool.withTransaction(async connection => {
    const currentSession = await createAuthorizationSession(connection, reference, { lock: true, profileFields: true });
    if (currentSession.mode !== 'enforced' || !currentSession.actor) throw authorizationError('authorization_forbidden');
    const person = await require('./personIdentityOverview').resolvePersonByLegacyHrId(hrId, connection, true);
    if (!person) throw authorizationError('authorization_forbidden');

    const accessByOrganization = new Map();
    const contexts = await managementActorContexts(connection, reference, currentSession);
    for (const context of contexts) {
      if (context.session.mode !== 'enforced') continue;
      const result = await directoryForSession(connection, context.session, context.organizationId,
        { personId: person.id }, context.actor.role === 'admin');
      const members = [...result.members.values()];
      if (!members.length) continue;
      const entry = accessByOrganization.get(context.organizationId) || { member: null, sessions: [], canCreate: false };
      entry.sessions.push(context.session);
      for (const member of members) {
        entry.member = mergeMemberAccess(entry.member, member);
        entry.canCreate = entry.canCreate || (member.row.membership_status === 'active'
          && context.session.hasExplicitEntry('hr.assignments.create'));
      }
      accessByOrganization.set(context.organizationId, entry);
    }
    const currentAccess = accessByOrganization.get(reference.organizationId);
    if (!currentAccess || !currentAccess.member) throw authorizationError('authorization_forbidden');

    const readableOrganizationIds = [...accessByOrganization.keys()];
    const editableOrganizationIds = [...accessByOrganization.entries()]
      .filter(([organizationId, entry]) => organizationCanEditAssignments(entry, organizationId))
      .map(([organizationId]) => organizationId);
    const data = await require('./personIdentityOverview').listPersonIdentityData(
      hrId, readableOrganizationIds, editableOrganizationIds, connection
    );
    if (!data) throw authorizationError('authorization_forbidden');
    const membershipsByOrganization = new Map();
    data.memberships.forEach(membership => {
      const organizationId = safeString(membership.org_id);
      const rows = membershipsByOrganization.get(organizationId) || [];
      rows.push(membership);
      membershipsByOrganization.set(organizationId, rows);
    });
    const dictionariesByOrganization = publicDictionariesByOrganization(data.dictionaries);
    const grantsByOrganization = new Map();
    const globalGrants = [];
    data.grants.forEach(grant => {
      if (!safeString(grant.org_id)) {
        globalGrants.push(grant);
        return;
      }
      const organizationId = safeString(grant.org_id);
      const rows = grantsByOrganization.get(organizationId) || [];
      rows.push(grant);
      grantsByOrganization.set(organizationId, rows);
    });
    const organizations = [];
    for (const [organizationId, access] of accessByOrganization) {
      const member = access.member;
      const membership = (membershipsByOrganization.get(organizationId) || [])
        .find(item => safeString(item.membership_id) === safeString(member.row.membership_id))
        || (membershipsByOrganization.get(organizationId) || [])[0];
      const active = member.row.membership_status === 'active';
      const writer = organizationId === reference.organizationId ? currentSession : null;
      const canAddAssignment = Boolean(active && access.canCreate && writer && writer.hasExplicitEntry('hr.assignments.create'));
      const assignments = member.fields.has('assignments')
        ? member.assignments.map(item => assignmentActions(item, access, organizationId, writer))
        : [];
      const orgGrants = grantsByOrganization.get(organizationId) || [];
      const adminIdentities = orgGrants.filter(grant => grantAllowed(access.sessions, grant, 'read', organizationId))
        .map(grant => ({ id: safeString(grant.legacy_admin_id), grantId: safeString(grant.id),
          adminLevel: safeString(grant.admin_level),
          adminLevelLabel: require('../../locales/zh-CN/core/personnel')[grant.admin_level === 'super_admin'
            ? 'superAdministrator' : 'regularAdministrator'],
          canDelete: grantAllowed(access.sessions, grant, 'delete', organizationId),
          organizationId }));
      const canEditAdmins = access.sessions.some(session => session.check({
        capability: 'system.adminAccounts.create',
        resource: { id: '', type: 'system.adminAccounts', organizationId }, businessAllowed: true
      }).allowed);
      const dictionaries = dictionariesByOrganization.get(organizationId)
        || { departments: [], identities: [], workGroups: [], assignmentNatures: [] };
      organizations.push({
        organizationId,
        organizationName: safeString(membership?.organization_name),
        hrId: safeString(membership?.legacy_hr_id || member.row.id),
        membershipStatus: member.row.membership_status,
        joinedAt: membership?.joined_at || null,
        leftAt: membership?.left_at || null,
        canReadAssignments: member.fields.has('assignments'),
        canEditAssignments: canAddAssignment || assignments.some(item => item.canEdit || item.canDelete),
        canAddAssignment,
        assignments,
        canReadAdmins: adminIdentities.length > 0,
        canEditAdmins,
        canAddAdmin: active && canEditAdmins && adminIdentities.length === 0,
        adminIdentities,
        dictionaries: { ...dictionaries, identityCategories: dictionaries.identities }
      });
    }
    const globalAdminIdentities = currentSession.isSuper
      ? globalGrants.filter(grant => grantAllowed(currentAccess.sessions, grant, 'read', reference.organizationId))
        .map(grant => ({ id: safeString(grant.legacy_admin_id), grantId: safeString(grant.id),
          adminLevel: 'super_admin',
          adminLevelLabel: require('../../locales/zh-CN/core/personnel').superAdministrator,
          canDelete: grantAllowed(currentAccess.sessions, grant, 'delete', reference.organizationId) }))
      : [];
    const personView = basics(currentAccess.member);
    return {
      status: 'success',
      person: { name: safeString(personView.name), ...(personView.studentId !== undefined ? { studentId: personView.studentId } : {}) },
      organizations,
      globalAdminIdentities,
      managementOrganizationId: reference.organizationId,
      canAddGlobalSuperAdmin: currentSession.isSuper
        && currentAccess.sessions.some(session => session.check({ capability: 'system.adminAccounts.create',
          resource: { id: '', type: 'system.adminAccounts', organizationId: reference.organizationId },
          businessAllowed: true }).allowed)
        && globalAdminIdentities.length === 0
    };
  });
}

async function exportTable(reference, payload) {
  return readDirectory(reference, { capabilities: ['hr.people.export'] }, access => buildExport(reference, payload, access));
}

async function buildExport(reference, payload, access) {
  const copy = require('../../locales/zh-CN/hrImport');
  const members = [...access.members.values()].filter(member => member.row.membership_status === 'active');
  const template = payload.includeProfile && members.length ? await require('./hrProfileTemplate').getActiveSnapshot() : null;
  const fields = template ? await require('./hrProfileField').getByTemplateId(template.id) : [];
  const visible = new Map();
  if (fields.length) {
    for (const member of members) {
      visible.set(member.row.id, new Set(visibleProfileFields(member, fields).map(field => field.id)));
    }
  }
  const exportedFields = fields.filter(field => members.some(member => visible.get(member.row.id).has(field.id)));
  const basic = [['name', 'name'], ['studentId', 'studentId'], ['nature', 'assignments'], ['department', 'assignments'], ['identity', 'assignments'], ['workGroup', 'assignments']]
    .filter(([, permission]) => members.some(member => member.fields.has(permission)));
  const data = [];
  const valueMaps = new Map();
  if (members.length && exportedFields.length) {
    const [values] = await pool.query(`SELECT r.hr_id,v.field_id,v.field_value FROM hr_profile_records r
      JOIN hr_profile_record_values v ON v.record_id=r.id AND v.org_id=r.org_id AND v.is_pending=0
      WHERE r.org_id=? AND r.hr_id IN (?) AND v.field_id IN (?)`,
    [reference.organizationId, members.map(member => member.row.id), exportedFields.map(field => field.id)]);
    for (const value of values) {
      if (!valueMaps.has(value.hr_id)) valueMaps.set(value.hr_id, new Map());
      valueMaps.get(value.hr_id).set(value.field_id, value.field_value);
    }
  }
  for (const member of members) {
    // 导出逐项列出任职，不需要目录的分类汇总。兼任人员的补充资料只组装一次。
    const person = visibleMemberFields(member);
    const valueMap = valueMaps.get(person.id);
    const fieldIds = visible.get(person.id);
    const profile = exportedFields.map(({ id }) => fieldIds.has(id) ? valueMap?.get(id) || '' : '');
    const assignments = person.assignments?.length ? person.assignments : [null];
    for (const assignment of assignments) {
      const cells = { name: person.name, studentId: person.studentId, nature: assignment?.assignmentNatureLabel,
        department: assignment?.department, identity: assignment?.identityCategoryName, workGroup: assignment?.workGroup };
      data.push(basic.map(([key]) => cells[key] || '').concat(profile));
    }
  }
  const headers = basic.map(([key]) => copy[key]).concat(exportedFields.map(field => field.label));
  if (payload.format === 'xlsx') {
    const buffer = await require('../../utils/excelFile').buildWorkbookBuffer(copy.maintenanceFile, [headers, ...data]);
    return { status: 'success', fileBase64: buffer.toString('base64'), extension: 'xlsx', instructions: [] };
  }
  return { status: 'success', headers, rows: data, instructions: [] };
}

function visibleProfileFields(member, fields) {
  return fields.filter(field => member.fields.has('profile:' + field.id)
    && (member.admin || !/(学号|学生号|student.?id|password|口令|密码|恢复码|认证码|openid|身份证)/i.test(field.label)));
}

function profileRow(row, member, fields, emptySummary, directoryFieldIds) {
  const result = basics(member);
  const visible = visibleProfileFields(member, fields);
  const keys = new Set();
  for (const field of visible) {
    keys.add(field.id);
    // 目录只收集表头所需的编号。个人资料始终用本人的可见字段裁剪。
    directoryFieldIds?.add(field.id);
  }
  const project = source => Object.fromEntries(Object.entries(source || {}).filter(([key]) => keys.has(key)));
  result.currentValues = project(row.currentValues);
  result.pendingValues = project(row.pendingValues);
  const summarize = values => visible.map(field => values[field.id] ? field.label + '：' + values[field.id] : '').filter(Boolean).join('；');
  result.currentSummary = summarize(result.currentValues) || emptySummary;
  result.pendingSummary = summarize(result.pendingValues);
  if (member.fields.has('reviewStatus')) {
    for (const key of ['recordId', 'auditStatus', 'reviewStatus', 'auditStatusText', 'rejectionReason', 'hasPending',
      'selfSubmittedAt', 'selfSubmittedByName', 'maintainedAt', 'maintainedByName', 'lastChangedAt']) result[key] = row[key];
    result.hasPending = row.hasPending && Object.keys(result.pendingValues).length > 0;
  }
  const missing = new Set(row.missingRequiredFieldIds || []);
  result.missingRequiredFieldIds = visible.filter(field => missing.has(field.id)).map(field => field.id);
  result.isComplete = result.missingRequiredFieldIds.length === 0;
  result.writableFieldIds = visible.filter(field => member.writableFields.has('profile:' + field.id)).map(field => field.id);
  result.canManagePeople = result.writableFieldIds.length > 0;
  const pendingIds = Object.keys(row.pendingValues || {});
  result.canReviewProfiles = pendingIds.length > 0 && pendingIds.every(id => keys.has(id))
    && member.reviewGrants.some(grant => pendingIds.every(id => grant.has('profile:' + id)));
  if (result.assignments) {
    result.department = result.departments.join('、');
    result.identity = result.identities.join('、');
    result.workGroup = result.workGroups.join('、');
  }
  return result;
}

module.exports = { directory, basics, readDirectory, organizationPeopleOverview, prepareWrite, createMember, deletionActor, globalDeletionActor, reviewTodos, profileSnapshotUnchanged, importAccess, templateAccess, governanceDirectory, personIdentities, exportTable, visibleProfileFields, profileRow };
