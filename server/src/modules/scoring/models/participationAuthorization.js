'use strict';

const { referenceFromRequest } = require('../../../core/services/authorizationReference');
const { requireLegacyWrite } = require('../../../core/models/authorizationBusinessRoute');
const { authorizationError } = require('../../../core/services/authorizationError');

function targetResource(row, organizationId) {
  if (row.targetKind === 'object') return {id:row.objectId||row.id,type:'scoring.participation',organizationId};
  const assignmentId = row.assignmentId || row.assignment_id || row.id || '';
  return { id: assignmentId, type: 'scoring.participation', organizationId,
    ownerPersonId: row.personId || row.person_id || '',
    assignment: { active: Boolean(assignmentId), id: assignmentId, organizationId,
      natureId: row.assignmentNature || row.assignmentKind || row.assignment_kind || '', departmentId: row.departmentId || row.department_id || '',
      identityCategoryId: row.identityId || row.identity_id || '', workGroupId: row.workGroupId || row.work_group_id || '' } };
}

// 业务路由先验证原评分/公示规则；此处只追加统一限制，不能替代原业务资格。
async function sessionFor(req, connection, organizationId, lock = true) {
  const reference = referenceFromRequest(req);
  if (!reference) {
    await requireLegacyWrite(connection, organizationId);
    return null;
  }
  if (reference.organizationId !== organizationId) throw authorizationError('authorization_forbidden');
  return require('../../../core/services/authorizationSession').createAuthorizationSession(connection, reference, { lock });
}

async function checkTarget(req, connection, organizationId, target, action, lockedActor) {
  let session;
  if (lockedActor) {
    const reference = referenceFromRequest(req);
    if (!reference || !lockedActor.active || organizationId !== reference.organizationId
      || ['organizationId', 'accountId', 'personId', 'sessionId', 'contextId'].some(key => lockedActor[key] !== reference[key])) {
      throw authorizationError('authorization_forbidden');
    }
    // 前面的行锁阻止撤销、切换或变更角色，但等待规则锁的时间可能跨过会话过期点。
    const [live] = await connection.query(
      `SELECT id FROM auth_sessions WHERE id=? AND account_id=? AND organization_id=? AND context_id=?
       AND status='active' AND revoked_at IS NULL AND expires_at>UTC_TIMESTAMP(3) FOR UPDATE`,
      [reference.sessionId, reference.accountId, organizationId, reference.contextId]);
    if (!live.length) throw authorizationError('authorization_forbidden');
    session = await require('../../../core/services/authorizationSession')
      .createActorAuthorizationSession(connection, lockedActor, { lock: true });
  } else {
    session = await sessionFor(req, connection, organizationId, action !== 'read');
  }
  const allows = (row, verb) => !session || session.check({ capability: 'scoring.participation.' + verb,
    resource: targetResource(row, organizationId), businessAllowed: true, businessGranted: true, legacyAllowed: true }).allowed;
  if (!allows(target, action)) throw authorizationError('authorization_forbidden');
  // 仅在当前事务内复用权限，未获准打开或新建的问卷不能增加可用额度。
  return row => allows(row, 'read') && allows(row, 'create');
}

async function checkPublication(req, connection, organizationId, publicationId, resourceType, action, lock = action !== 'read') {
  const session = await sessionFor(req, connection, organizationId, lock);
  if (session && !session.check({ capability: resourceType + '.' + action,
    resource: { id: publicationId, type: resourceType, organizationId },
    businessAllowed: true, businessGranted: true, legacyAllowed: true }).allowed) throw authorizationError('authorization_forbidden');
}

async function filterTargets(req, organizationId, rows) {
  return require('../../../config/db').withTransaction(async connection => {
    const session = await sessionFor(req, connection, organizationId, false);
    return session ? rows.filter(row => session.check({ capability: 'scoring.participation.read',
      resource: targetResource(row, organizationId), businessAllowed: true, businessGranted: true, legacyAllowed: true }).allowed) : rows;
  });
}

module.exports = { checkTarget, checkPublication, filterTargets, targetResource };
