const localeCopy = require('../../locales/zh-CN/generated/core/routes/unifiedAuth');
const personnelCopy = require('../../locales/zh-CN/core/personnel');
const webSessionCopy = require('../../locales/zh-CN/core/webSession');
const accountCopy = require('../../locales/zh-CN/authorization').unified;
const express = require('express');
const { safeString } = require('../../utils/helpers');
const pool = require('../../config/db');
const identityModel = require('../models/unifiedIdentity');
const sessionDeviceModel = require('../models/sessionDevice');
const systemConfigModel = require('../models/systemConfig');
const unifiedAuth = require('../services/unifiedAuth');
const { selectClientContexts } = require('../services/authorizationIdentityModel');
const governanceAuthorization = require('../models/accountGovernanceAuthorization');
const webSessionCookie = require('../services/webSessionCookie');
const { resolveUnifiedSession, readRequestToken } = require('../../middleware/auth');
const {
  scopeAccountSessions
} = require('../services/adminPermissions');

const router = express.Router();

async function withSystemTimezone(payload) {
  const config = await systemConfigModel.get();
  return Object.assign({}, payload, {
    systemTimezoneOffset: config ? config.timezone : 8,
    timezoneConfigVersion: config ? String(config.timezone_config_version || 1) : '1'
  });
}

function metadata(req) {
  return {
    requestId: safeString(req.requestId),
    ip: safeString(req.ip)
  };
}

// 认证码有效期由管理端手动设置（小时），未传时由模型层回落到默认 48 小时。
function metadataWithHours(req) {
  return Object.assign({}, metadata(req), {
    expiresInHours: req.body && req.body.expiresInHours
  });
}

function sendError(req, res, error) {
  if (error.code === 'authorization_forbidden') {
    return res.status(403).json({ status: 'permission_denied', message: localeCopy.copy_79c2622548 });
  }
  if (error instanceof identityModel.IdentityError) {
    return res.status(error.httpStatus).json({
      status: error.code,
      message: error.message
    });
  }
  req.logger.error('Unified authentication operation failed', {
    error: error.message,
    path: req.path
  });
  return res.status(500).json({ status: 'error', message: localeCopy.copy_047d735538 });
}

function requireUnifiedSession(req) {
  if (!req.authSession || !req.authAccount || !req.authContext) {
    throw new identityModel.IdentityError('client_upgrade_required', localeCopy.copy_cffa8244af, 426);
  }
}

/**
 * 网页会话把令牌写进 HttpOnly Cookie，并从响应体里移除明文令牌。
 * 小程序请求不经过这里，响应结构保持原样。
 */
function applyWebSessionCookie(req, res, payload, maxAgeSeconds) {
  if (!payload || typeof payload !== 'object' || !payload.token) return payload;
  res.setHeader('Set-Cookie', webSessionCookie.buildWebSessionSetCookie(
    payload.token,
    maxAgeSeconds,
    webSessionCookie.isSecureRequest(req)
  ));
  const rest = Object.assign({}, payload);
  delete rest.token;
  rest.webSession = true;
  return rest;
}

/**
 * 切换工作角色会重新签发令牌，Cookie 的存活时间按服务端会话剩余时间计算，
 * 不能按新的完整时长顺延，否则浏览器会留着一个已经失效的凭证。
 */
function remainingSessionSeconds(session) {
  const raw = session && session.expires_at;
  if (!raw) return 0;
  const expiresAt = raw instanceof Date ? raw.getTime() : new Date(raw).getTime();
  if (!Number.isFinite(expiresAt)) return 0;
  return Math.max(0, Math.floor((expiresAt - Date.now()) / 1000));
}

async function requireAdminPermission(req, permissionKey) {
  requireUnifiedSession(req);
  if (req.unifiedAuthorization?.reference) {
    const reference = req.unifiedAuthorization.reference;
    const action = safeString(req.body?.action);
    const read = req.method === 'GET' || ['', 'list', 'get', 'eligible', 'eligible_accounts'].includes(action);
    const accountAction = {
      '/admin/auth/security': 'read',
      '/admin/auth/security/sessions/revoke': 'revokeSession',
      '/admin/auth/security/passphrase': 'resetPassphrase',
      '/admin/auth/security/passphrase/revoke': 'revokePassphrase'
    }[req.route?.path || req.path] || ({ freeze: 'freeze', unfreeze: 'freeze', issue_codes: 'manageRecoveryCode',
      revoke_codes: 'manageRecoveryCode', approve: 'approveRecovery' }[action] || 'update');
    let capability = {
      'auth.identity.verify': 'auth.identity.' + (read ? 'read' : 'verify'),
      'auth.accounts.recover': 'auth.recovery.' + (read ? 'read' : 'update'),
      'auth.accounts.global_manage': 'auth.accounts.' + accountAction,
      'auth.accounts.audit': 'auth.audit.read',
      'auth.policy.manage': 'auth.policy.' + (req.method === 'GET' || action === 'get' ? 'read' : 'update')
    }[permissionKey];
    if (!capability) throw new identityModel.IdentityError('permission_denied', localeCopy.copy_79c2622548, 403);
    const requestedOrganization = safeString(req.body?.organizationId || req.query?.organizationId);
    if (requestedOrganization && requestedOrganization !== reference.organizationId) {
      throw new identityModel.IdentityError('permission_denied', localeCopy.copy_79c2622548, 403);
    }
    const accountOperations = capability === 'auth.accounts.read'
      ? await governanceAuthorization.readAccountOperations(reference, { personId: safeString(req.body?.personId) })
      : null;
    if (accountOperations && !accountOperations.read) {
      if (!accountOperations.resetPassphrase && !accountOperations.revokeSession) {
        throw new identityModel.IdentityError('permission_denied', localeCopy.copy_79c2622548, 403);
      }
      capability = accountOperations.revokeSession ? 'auth.accounts.revokeSession' : 'auth.accounts.resetPassphrase';
    }
    const actor = await governanceAuthorization.authorize(reference, capability);
    return { ...req.authContext, adminLevel: actor.isSuper ? 'super_admin' : 'admin',
      accountOperations,
      unifiedAuthorization: actor.unifiedAuthorization === true,
      organizationId: reference.organizationId,
      authorizeGovernance: (connection, target) => governanceAuthorization.check(connection, reference, capability, target),
      recheckGovernance: target => governanceAuthorization.authorize(reference, capability, target),
      scopeGovernanceRows: rows => governanceAuthorization.filterAuthorizedPeople(reference, capability, rows) };
  }
  if (req.authContext.role !== 'admin') {
    throw new identityModel.IdentityError('admin_role_required', localeCopy.copy_278fb8d3d0, 403);
  }
  const context = await unifiedAuth.decorateContext(req.authContext);
  const permissions = context.permissions || [];
  if (!permissions.includes('*') && !permissions.includes(permissionKey)) {
    throw new identityModel.IdentityError('permission_denied', localeCopy.copy_79c2622548, 403);
  }
  const authorizeLegacyGovernance = connection =>
    require('../models/authorizationBusinessRoute').requireLegacyWrite(connection, req.authContext.organizationId);
  return { ...context, authorizeLegacyGovernance,
    recheckGovernance: () => pool.withTransaction(authorizeLegacyGovernance) };
}

function scopedGovernanceRows(actor, rows) {
  return actor.scopeGovernanceRows ? actor.scopeGovernanceRows(rows) : rows;
}

function governanceOrganization(actor, requested) {
  if (actor.authorizeGovernance) return actor.organizationId;
  return actor.adminLevel === 'super_admin' ? safeString(requested) : actor.organizationId;
}

function mapSecuritySession(item) {
  return {
    id: safeString(item.id),
    contextId: safeString(item.context_id),
    organizationId: safeString(item.organization_id),
    organizationName: safeString(item.organization_name),
    role: safeString(item.role),
    deviceLabel: item.device_model || item.device_platform || localeCopy.copy_6378c3f013,
    platform: safeString(item.device_platform),
    model: safeString(item.device_model),
    recognized: Boolean(item.device_key_hash),
    currentDevice: false,
    lastSeenAt: item.last_seen_at || null
  };
}

const DEVICE_KEY_PATTERN = /^[a-f0-9]{64}$/i;

/**
 * 会话按设备识别码归并：同一台设备上的多次登录（不同岗位、不同认证方式、
 * 退出后重登）只算一台登录设备。没有识别码的会话归入一组“无法识别的设备”。
 */
function groupSessionsByDevice(sessions, currentDeviceHash) {
  const order = [];
  const groups = new Map();
  (sessions || []).forEach((session) => {
    const key = safeString(session && session.device_key_hash);
    if (!groups.has(key)) {
      groups.set(key, []);
      order.push(key);
    }
    groups.get(key).push(session);
  });
  const current = safeString(currentDeviceHash);
  return order.map((key) => {
    // listSessions 已按 last_seen_at 倒序，第一行就是这台设备最近一次登录。
    const list = groups.get(key);
    const latest = list[0] || {};
    return {
      deviceKey: key,
      recognized: Boolean(key),
      platform: safeString(latest.device_platform),
      model: safeString(latest.device_model),
      sessionCount: list.length,
      role: safeString(latest.role),
      organizationName: safeString(latest.organization_name),
      lastSeenAt: latest.last_seen_at || null,
      currentDevice: Boolean(key && current && key === current)
    };
  });
}

function mapSecurityDevice(group) {
  return {
    deviceKey: group.deviceKey,
    recognized: group.recognized,
    deviceLabel: group.model || group.platform || localeCopy.copy_6378c3f013,
    platform: group.platform,
    model: group.model,
    sessionCount: group.sessionCount,
    role: group.role,
    organizationName: group.organizationName,
    lastSeenAt: group.lastSeenAt,
    currentDevice: group.currentDevice,
    current: group.currentDevice
  };
}

async function resolveMemberAccount(req, personId) {
  const account = await identityModel.getAccountByPersonInOrg(
    safeString(personId),
    req.authContext.organizationId
  );
  if (!account) {
    throw new identityModel.IdentityError('member_account_not_found', localeCopy.copy_3b60b7e276, 404);
  }
  return account;
}

function claimPolicyOpen(policy) {
  if (!policy || !policy.initial_claim_enabled) return false;
  const now = Date.now();
  if (policy.claim_starts_at && new Date(policy.claim_starts_at).getTime() > now) return false;
  if (policy.claim_ends_at && new Date(policy.claim_ends_at).getTime() < now) return false;
  return true;
}

router.post('/auth/wechat/session', async (req, res) => {
  try {
    const result = await unifiedAuth.startWechatSession(req.body || {}, metadata(req));
    return res.json(await withSystemTimezone(result));
  } catch (error) {
    return sendError(req, res, error);
  }
});

router.post('/auth/claims', async (req, res) => {
  try {
    const bootstrapId = unifiedAuth.bootstrapIdFromRequest(req);
    const policy = await identityModel.getPolicy();
    if (!claimPolicyOpen(policy)) {
      return res.status(403).json({
        status: 'claim_paused',
        message: localeCopy.copy_2af0dcac0d
      });
    }
    const result = await identityModel.createClaim(bootstrapId, {
      name: req.body && req.body.name,
      studentId: req.body && req.body.studentId,
      organizationId: req.body && req.body.organizationId,
      requestId: req.requestId,
      ip: req.ip
    });
    return res.json({
      status: 'accepted',
      claimId: result.claimId,
      message: localeCopy.copy_93421f1a7c
    });
  } catch (error) {
    return sendError(req, res, error);
  }
});

router.post('/auth/claims/verify', async (req, res) => {
  try {
    const bootstrapId = unifiedAuth.bootstrapIdFromRequest(req);
    const account = await identityModel.verifyClaim(
      bootstrapId,
      req.body && req.body.claimId,
      req.body && req.body.verificationCode,
      metadata(req)
    );
    const result = await unifiedAuth.createAuthenticatedSession(account, { identityModel: req.body && req.body.identityModel }, metadata(req));
    if (account.rotatedRecoveryCode) result.recoveryCode = account.rotatedRecoveryCode;
    return res.json(await withSystemTimezone(result));
  } catch (error) {
    return sendError(req, res, error);
  }
});

router.post('/auth/claims/redeem', async (req, res) => {
  try {
    const bootstrapId = unifiedAuth.bootstrapIdFromRequest(req);
    const account = await identityModel.redeemInitialInvite(bootstrapId, {
      name: req.body && req.body.name,
      studentId: req.body && req.body.studentId,
      organizationId: req.body && req.body.organizationId,
      code: req.body && (req.body.code || req.body.verificationCode)
    }, metadata(req));
    return res.json(await withSystemTimezone(
      await unifiedAuth.createAuthenticatedSession(account, { identityModel: req.body && req.body.identityModel }, metadata(req))
    ));
  } catch (error) {
    return sendError(req, res, error);
  }
});

router.post('/auth/password/session', async (req, res) => {
  try {
    // 网页会话：浏览器里没有可用的微信登录凭据，因此不提供微信绑定邀请，
    // 令牌改由服务端写进 HttpOnly Cookie，响应体里不再出现明文令牌。
    const webSession = Boolean(req.body && req.body.webSession === true);
    const account = await identityModel.authenticateWithPassphrase(
      req.body && req.body.studentId,
      req.body && req.body.passphrase
    );
    const hasWechatCode = !webSession && Boolean(req.body && (req.body.code || req.body.openid));
    let openid = '';
    let bindingAvailable = false;
    // 微信只提供登录后可选的绑定邀请；交换失败不能否定已经验证的口令。
    if (hasWechatCode && !account.openid_hash) {
      try {
        openid = await unifiedAuth.exchangeWechatCode(req.body.code, req.body.openid);
        bindingAvailable = await identityModel.canOfferWechatBinding(account.id, openid);
      } catch (_) {
        openid = '';
      }
    }
    const temporaryOptions = identityModel.temporaryPasswordSessionOptions(openid);
    await identityModel.appendAuditEvent({ eventType: 'password_session_created', targetPersonId: account.person_id,
      accountId: account.id, requestId: req.requestId, ip: req.ip });
    const payload = await unifiedAuth.createAuthenticatedSession(account, {
      contextId: req.body && req.body.preferredContextId,
      organizationId: req.body && req.body.preferredOrganizationId,
      identityId: req.body && req.body.preferredIdentityId,
      identityModel: req.body && req.body.identityModel
    }, metadata(req), temporaryOptions);
    if (!webSession && !account.openid_hash && openid && bindingAvailable) {
      payload.bindingOffer = {
        available: true,
        currentWechatBound: false,
        requiresWechatCode: false
      };
    }
    // 未检查当前微信只能请求登录后的独立检查，不能声明可绑定。
    if (!webSession && !account.openid_hash && req.body && req.body.requestBindingOffer === true) {
      payload.bindingOfferCheck = true;
    }
    const withTimezone = await withSystemTimezone(payload);
    if (!webSession) return res.json(withTimezone);
    return res.json(applyWebSessionCookie(req, res, withTimezone, withTimezone.expiresIn));
  } catch (error) {
    return sendError(req, res, error);
  }
});

/**
 * 网页退出登录。
 *
 * 这个入口不要求当前凭证仍然有效：凭证已经过期或被吊销时，用户依然需要能清掉
 * 浏览器里的痕迹。服务端会话能确认身份时才顺带吊销，确认不了也不影响清 Cookie。
 */
router.post('/auth/web/logout', async (req, res) => {
  res.setHeader('Set-Cookie', webSessionCookie.buildClearedWebSessionCookie(
    webSessionCookie.isSecureRequest(req)
  ));
  let revoked = false;
  try {
    const { token } = readRequestToken(req);
    const resolved = token ? await resolveUnifiedSession(token) : null;
    if (resolved) {
      require('../../utils/operationContext').identify(resolved.account, resolved.context);
      revoked = await identityModel.revokeSession(resolved.account.id, resolved.session.id, '');
    }
  } catch (error) {
    req.logger.error('Web session logout failed', { error: error.message, path: req.path });
  }
  return res.json({ status: 'success', revoked, message: webSessionCopy.logoutDone });
});

router.post('/auth/security/wechat-binding-offer', async (req, res) => {
  try {
    requireUnifiedSession(req);
    if (req.authSession.binding_mode !== 'temporary') {
      return res.json({ status: 'success', available: false });
    }
    const openid = await unifiedAuth.exchangeWechatCode(req.body && req.body.code);
    const available = await identityModel.canOfferWechatBinding(req.authAccount.id, openid);
    // 只回答当前绑定是否可行，不暴露微信所属账号或人员信息。
    return res.json({ status: 'success', available });
  } catch (error) {
    return sendError(req, res, error);
  }
});

router.post('/auth/security/bind-current-wechat', async (req, res) => {
  try {
    requireUnifiedSession(req);
    if (req.authSession.binding_mode !== 'temporary') {
      throw new identityModel.IdentityError('invalid_params', localeCopy.copy_cffa8244af, 400);
    }
    if (req.body && req.body.code) {
      const openid = await unifiedAuth.exchangeWechatCode(req.body.code);
      await identityModel.bindWechatAfterPassphraseLogin(req.authAccount.id, openid, metadata(req));
    } else {
      await identityModel.bindTemporaryPasswordSessionOpenid(req.authAccount.id, req.authSession);
    }
    return res.json({ status: 'success' });
  } catch (error) {
    return sendError(req, res, error);
  }
});

async function sendContexts(req, res) {
  try {
    requireUnifiedSession(req);
    const requestedModel = req.method === 'GET' ? req.query.identityModel : req.body && req.body.identityModel;
    const client = selectClientContexts(await identityModel.listContexts(req.authAccount.id), requestedModel);
    const contexts = await unifiedAuth.decorateContexts(client.contexts);
    const currentContext = contexts.find(item => item.contextId === req.authContext.contextId)
      || (client.identityModel === 'unified' ? null : req.authContext);
    const catalog = unifiedAuth.buildContextCatalog(contexts, currentContext);
    return res.json(await withSystemTimezone({
      status: 'success',
      identityModel: client.identityModel,
      needsContextSelection: currentContext === null,
      currentContextId: currentContext?.contextId || '',
      context: currentContext,
      user: unifiedAuth.profileFromContext(currentContext),
      contexts,
      workContexts: catalog.workContexts,
      selection: catalog.selection,
      organizations: catalog.organizations,
      identities: catalog.identities
    }));
  } catch (error) {
    return sendError(req, res, error);
  }
}

router.get('/auth/contexts', sendContexts);
router.post('/auth/contexts', sendContexts);

router.post('/auth/contexts/activate', async (req, res) => {
  try {
    requireUnifiedSession(req);
    const requestedContextId = safeString(req.body && (req.body.contextId || req.body.workContextId));
    const requestedOrganizationId = safeString(req.body && req.body.organizationId);
    const requestedIdentityId = safeString(req.body && req.body.identityId);
    const requestedModel = req.body && req.body.identityModel;
    if (!requestedContextId && (!requestedOrganizationId || !requestedIdentityId)) {
      throw new identityModel.IdentityError('invalid_params', personnelCopy.organizationSelectionExpired, 400);
    }
    const previousContext = req.authContext;
    const context = await identityModel.activateSelection(
      req.authSession.id,
      req.authAccount.id,
      {
        contextId: requestedContextId,
        organizationId: requestedOrganizationId,
        identityId: requestedIdentityId,
        identityModel: requestedModel
      }
    );
    require('../../utils/operationContext').identify(req.authAccount, context);
    const decorated = await unifiedAuth.decorateContext(context);
    const client = selectClientContexts(await identityModel.listContexts(req.authAccount.id), requestedModel);
    const contexts = await unifiedAuth.decorateContexts(client.contexts);
    const catalog = unifiedAuth.buildContextCatalog(contexts, decorated);
    await identityModel.appendAuditEvent({
      eventType: 'auth_context_activated',
      actorPersonId: req.authAccount.personId,
      targetPersonId: req.authAccount.personId,
      accountId: req.authAccount.id,
      organizationId: decorated.organizationId,
      contextId: decorated.contextId,
      requestId: req.requestId,
      ip: req.ip,
      detail: {
        previousOrganizationId: previousContext.organizationId,
        previousIdentityId: previousContext.authIdentityId,
        organizationId: decorated.organizationId,
        identityId: decorated.authIdentityId,
        role: decorated.role,
        identityType: decorated.identityType,
        identityScope: decorated.identityScope
      }
    });
    const activated = await withSystemTimezone({
      status: 'success',
      identityModel: client.identityModel,
      token: unifiedAuth.signAccessToken(
        Object.assign({}, req.authSession, { context: decorated }),
        {
          id: req.authAccount.id,
          token_version: req.authAccount.tokenVersion
        }
      ),
      context: decorated,
      contexts,
      workContexts: catalog.workContexts,
      selection: catalog.selection,
      organizations: catalog.organizations,
      identities: catalog.identities,
      user: unifiedAuth.profileFromContext(decorated),
      activeRole: decorated.role,
      activeOrg: { id: decorated.organizationId, name: decorated.organizationName }
    });
    // 网页会话换角色时重新签发令牌，浏览器侧换成新 Cookie，响应体里没有明文令牌。
    if (req.authTokenSource === 'cookie') {
      return res.json(applyWebSessionCookie(
        req,
        res,
        activated,
        remainingSessionSeconds(req.authSession)
      ));
    }
    return res.json(activated);
  } catch (error) {
    return sendError(req, res, error);
  }
});

router.post('/auth/security/device', async (req, res) => {
  try {
    requireUnifiedSession(req);
    const device = req.body && req.body.device;
    if (!device || typeof device !== 'object' || Array.isArray(device)
      || typeof device.persistent !== 'boolean'
      || !['id', 'platform', 'model'].every(key => typeof device[key] === 'string')
      || device.id.length > 128 || device.platform.length > 24 || device.model.length > 96
      || (device.persistent && !/^[A-Za-z0-9_-]{16,128}$/.test(device.id))) {
      throw new identityModel.IdentityError('invalid_params', localeCopy.copy_6267781771, 400);
    }
    // 上报设备即把该账号在这台设备上的其它活跃会话作废：登录设备只按设备区分。
    const updated = await sessionDeviceModel.updateCurrentSession(req.authAccount.id, req.authSession.id, device);
    return res.json({
      status: updated.updated ? 'success' : 'not_found',
      revokedDevices: updated.revoked
    });
  } catch (error) { return sendError(req, res, error); }
});

router.all('/auth/security', async (req, res) => {
  try {
    requireUnifiedSession(req);
    // 集中打开账号安全页时，每个请求只占一个查询位置，避免挤满共享连接池。
    const policy = await identityModel.getPolicy();
    const sessions = await identityModel.listSessions(req.authAccount.id);
    const devices = groupSessionsByDevice(sessions, req.authSession.device_key_hash);
    return res.json({
      status: 'success',
      bindingStatus: 'verified',
      account: {
        name: req.authAccount.name,
        studentId: req.authAccount.studentId
      },
      policy: {
        allowRecoveryCode: Boolean(policy && policy.allow_recovery_code),
        allowPassphrase: Boolean(policy && policy.allow_passphrase)
      },
      sessions: sessions.map((item) => ({
        id: safeString(item.id),
        contextId: safeString(item.context_id),
        organizationId: safeString(item.organization_id),
        organizationName: safeString(item.organization_name),
        role: safeString(item.role),
        deviceLabel: item.device_model || item.device_platform || localeCopy.copy_6378c3f013,
        platform: safeString(item.device_platform),
        model: safeString(item.device_model),
        recognized: Boolean(item.device_key_hash),
        currentDevice: Boolean(item.device_key_hash && req.authSession.device_key_hash
          && item.device_key_hash === req.authSession.device_key_hash),
        current: safeString(item.id) === safeString(req.authSession.id),
        createdAt: item.created_at,
        lastSeenAt: item.last_seen_at,
        expiresAt: item.expires_at
      })),
      devices: devices.map(mapSecurityDevice)
    });
  } catch (error) {
    return sendError(req, res, error);
  }
});

router.post('/auth/security/recovery-credential', async (req, res) => {
  try {
    requireUnifiedSession(req);
    const method = safeString(req.body && req.body.method);
    if (!['recovery_code', 'passphrase'].includes(method)) {
      throw new identityModel.IdentityError('invalid_params', localeCopy.copy_6267781771, 400);
    }
    const result = await identityModel.configureRecoveryCredential(
      req.authAccount.id,
      method,
      req.body && req.body.value
    );
    await identityModel.appendAuditEvent({
      eventType: 'recovery_credential_configured',
      actorPersonId: req.authAccount.personId,
      targetPersonId: req.authAccount.personId,
      accountId: req.authAccount.id,
      organizationId: req.authContext.organizationId,
      contextId: req.authContext.contextId,
      requestId: req.requestId,
      ip: req.ip,
      detail: { method }
    });
    return res.json(Object.assign({ status: 'success' }, result));
  } catch (error) {
    return sendError(req, res, error);
  }
});

router.post('/auth/security/sessions/revoke', async (req, res) => {
  try {
    requireUnifiedSession(req);
    const body = req.body || {};
    // 传 deviceKey 表示“退出这台设备”：吊销该设备上的全部会话（当前会话除外）；
    // 空字符串代表没有识别码的那一组“无法识别的设备”。
    if (Object.prototype.hasOwnProperty.call(body, 'deviceKey')) {
      const deviceKey = typeof body.deviceKey === 'string' ? body.deviceKey.trim() : '';
      if (deviceKey !== '' && !DEVICE_KEY_PATTERN.test(deviceKey)) {
        throw new identityModel.IdentityError('invalid_params', localeCopy.copy_6267781771, 400);
      }
      const revokedCount = await identityModel.revokeSessionsByDeviceKey(
        req.authAccount.id,
        deviceKey,
        req.authSession.id
      );
      return res.json({
        status: revokedCount > 0 ? 'success' : 'not_found',
        revokedCount,
        message: localeCopy.copy_c69999ba88
      });
    }
    const revoked = await identityModel.revokeSession(
      req.authAccount.id,
      body.sessionId,
      req.authSession.id
    );
    return res.json({
      status: revoked ? 'success' : 'not_found',
      message: revoked ? localeCopy.copy_c69999ba88 : localeCopy.copy_c69999ba88
    });
  } catch (error) {
    return sendError(req, res, error);
  }
});

router.post('/admin/auth/security', async (req, res) => {
  try {
    const actor = await requireAdminPermission(req, 'auth.accounts.global_manage');
    const account = await identityModel.getMemberAccountSubjectByPersonInOrg(
      safeString(req.body && req.body.personId),
      req.authContext.organizationId
    );
    if (!account) {
      throw new identityModel.IdentityError('member_not_found', localeCopy.copy_3b60b7e276, 404);
    }
    const accountExists = Boolean(account.account_id);
    const { accountOperations } = actor;
    // 单项授权只返回对应操作所需的字段。结束登录仅展示本组织的可撤销会话。
    if (accountOperations && !accountOperations.read) {
      const detail = { status: 'success', accountExists, canGlobalManage: false };
      if (accountOperations.resetPassphrase) {
        detail.passphraseSet = accountExists && await identityModel.getPassphraseStatus(account.account_id);
      }
      if (accountOperations.revokeSession) {
        const sessions = accountExists ? await identityModel.listRevocableSessions(
          account.account_id, actor.organizationId, req.authSession.id
        ) : [];
        detail.sessions = sessions.map(item => ({ id: safeString(item.id),
          deviceLabel: item.device_model || item.device_platform || localeCopy.copy_6378c3f013,
          lastSeenAt: item.last_seen_at || null }));
      }
      const latest = await governanceAuthorization.readAccountOperations(req.unifiedAuthorization.reference,
        { personId: account.person_id, accountId: account.account_id });
      if (!latest || (accountOperations.resetPassphrase && !latest.resetPassphrase)
        || (accountOperations.revokeSession && !latest.revokeSession)) {
        throw new identityModel.IdentityError('permission_denied', localeCopy.copy_79c2622548, 403);
      }
      detail.accountOperations = latest;
      require('../../utils/operationContext').markReadTarget(account.person_id);
      return res.json(detail.sessions ? await withSystemTimezone(detail) : detail);
    }
    let canGlobalManage = true;
    if (req.unifiedAuthorization?.reference) {
      try {
        await governanceAuthorization.authorize(req.unifiedAuthorization.reference, 'auth.accounts.update',
          { personId: account.person_id, accountId: account.account_id });
      } catch (error) {
        if (error.code !== 'authorization_forbidden') throw error;
        canGlobalManage = false;
      }
    }
    const sessions = accountExists ? scopeAccountSessions(
      await identityModel.listSessions(account.account_id),
      actor.organizationId,
      canGlobalManage && (!actor.unifiedAuthorization || actor.adminLevel === 'super_admin')
    ) : [];
    const devices = groupSessionsByDevice(sessions, req.authSession.device_key_hash);
    const passphraseSet = accountExists
      ? await identityModel.getPassphraseStatus(account.account_id)
      : false;
    if (actor.recheckGovernance) await actor.recheckGovernance({ personId: account.person_id, accountId: account.account_id });
    require('../../utils/operationContext').markReadTarget(account.person_id);
    return res.json(await withSystemTimezone({
      status: 'success',
      account: { name: account.name, ...(!actor.unifiedAuthorization ? { studentId: account.student_id } : {}) },
      accountExists,
      bindingStatus: accountExists ? safeString(account.account_status) : 'unbound',
      canGlobalManage,
      ...(accountOperations ? { accountOperations } : {}),
      passphraseSet,
      sessions: sessions.map(mapSecuritySession),
      devices: devices.map(mapSecurityDevice)
    }));
  } catch (error) {
    return sendError(req, res, error);
  }
});

router.post('/admin/auth/security/sessions/revoke', async (req, res) => {
  try {
    const actor = await requireAdminPermission(req, 'auth.accounts.global_manage');
    const body = req.body || {};
    const account = await resolveMemberAccount(req, body.personId);
    const scopedOrg = actor.unifiedAuthorization && actor.adminLevel !== 'super_admin' ? actor.organizationId : undefined;
    if (Object.prototype.hasOwnProperty.call(body, 'deviceKey')) {
      const deviceKey = typeof body.deviceKey === 'string' ? body.deviceKey.trim() : '';
      if (deviceKey !== '' && !DEVICE_KEY_PATTERN.test(deviceKey)) {
        throw new identityModel.IdentityError('invalid_params', localeCopy.copy_72b5b8b086, 400);
      }
      const revokedCount = await pool.withTransaction(async (connection) => {
        if (actor.authorizeLegacyGovernance) await actor.authorizeLegacyGovernance(connection);
        if (actor.authorizeGovernance) await actor.authorizeGovernance(connection, { personId: account.person_id, accountId: account.account_id });
        if (scopedOrg !== undefined) await governanceAuthorization.check(connection, req.unifiedAuthorization.reference,
          'auth.accounts.read', { personId: account.person_id, accountId: account.account_id });
        const changed = await identityModel.revokeSessionsByDeviceKey(
          account.account_id,
          deviceKey,
          req.authSession.id,
          connection,
          scopedOrg
        );
        await identityModel.appendAuditEvent({
          connection,
          eventType: 'admin_session_revoked',
          actorPersonId: req.authAccount.personId,
          targetPersonId: account.person_id,
          accountId: account.account_id,
          organizationId: req.authContext.organizationId,
          contextId: req.authContext.contextId,
          requestId: req.requestId,
          ip: req.ip,
          outcome: changed > 0 ? 'success' : 'not_found',
          detail: { deviceKey, revokedCount: changed }
        });
        return changed;
      });
      return res.json({
        status: revokedCount > 0 ? 'success' : 'not_found',
        revokedCount,
        message: localeCopy.copy_c69999ba88
      });
    }
    const sessionId = safeString(body.sessionId);
    if (!sessionId) {
      throw new identityModel.IdentityError('invalid_params', localeCopy.copy_72b5b8b086, 400);
    }
    const revoked = await pool.withTransaction(async (connection) => {
      if (actor.authorizeLegacyGovernance) await actor.authorizeLegacyGovernance(connection);
      if (actor.authorizeGovernance) await actor.authorizeGovernance(connection, { personId: account.person_id, accountId: account.account_id });
      const changed = await identityModel.revokeSession(
        account.account_id,
        sessionId,
        req.authSession.id,
        connection,
        scopedOrg
      );
      await identityModel.appendAuditEvent({
        connection,
        eventType: 'admin_session_revoked',
        actorPersonId: req.authAccount.personId,
        targetPersonId: account.person_id,
        accountId: account.account_id,
        organizationId: req.authContext.organizationId,
        contextId: req.authContext.contextId,
        requestId: req.requestId,
        ip: req.ip,
        outcome: changed ? 'success' : 'not_found',
        detail: { sessionId }
      });
      return changed;
    });
    return res.json({ status: revoked ? 'success' : 'not_found', message: localeCopy.copy_c69999ba88 });
  } catch (error) {
    return sendError(req, res, error);
  }
});

router.post('/admin/auth/security/passphrase', async (req, res) => {
  try {
    const actor = await requireAdminPermission(req, 'auth.accounts.global_manage');
    const expected = req.body?.expectedPassphraseSet;
    if (expected !== undefined && typeof expected !== 'boolean') {
      throw new identityModel.IdentityError('invalid_params', accountCopy.passphraseStatusChanged, 400);
    }
    const result = await pool.withTransaction(async (connection) => {
      if (actor.authorizeLegacyGovernance) await actor.authorizeLegacyGovernance(connection);
      if (actor.authorizeGovernance) await actor.authorizeGovernance(connection, { personId: safeString(req.body && req.body.personId) });
      const account = await identityModel.ensureAccountForActiveMember(
        safeString(req.body && req.body.personId),
        req.authContext.organizationId,
        connection
      );
      if (!account) {
        throw new identityModel.IdentityError('member_not_found', localeCopy.copy_3b60b7e276, 404);
      }
      // 旧客户端不传预期状态。新版确认的初设或重置条件已变化时整笔回滚。
      if (expected !== undefined && await identityModel.getPassphraseStatus(account.account_id, connection) !== expected) {
        throw new identityModel.IdentityError('passphrase_status_changed', accountCopy.passphraseStatusChanged, 409);
      }
      await identityModel.configureRecoveryCredential(
        account.account_id,
        'passphrase',
        req.body && req.body.value,
        connection
      );
      await identityModel.appendAuditEvent({
        connection,
        eventType: 'admin_passphrase_configured',
        actorPersonId: req.authAccount.personId,
        targetPersonId: account.person_id,
        accountId: account.account_id,
        organizationId: req.authContext.organizationId,
        contextId: req.authContext.contextId,
        requestId: req.requestId,
        ip: req.ip,
        detail: { method: 'passphrase' }
      });
      return {
        accountId: account.account_id,
        accountInitialized: Boolean(account.accountInitialized)
      };
    });
    return res.json(Object.assign({ status: 'success', passphraseSet: true }, result));
  } catch (error) {
    return sendError(req, res, error);
  }
});

router.post('/admin/auth/security/passphrase/revoke', async (req, res) => {
  try {
    const actor = await requireAdminPermission(req, 'auth.accounts.global_manage');
    const account = await resolveMemberAccount(req, req.body && req.body.personId);
    const revoked = await pool.withTransaction(async (connection) => {
      if (actor.authorizeLegacyGovernance) await actor.authorizeLegacyGovernance(connection);
      if (actor.authorizeGovernance) await actor.authorizeGovernance(connection, { personId: account.person_id, accountId: account.account_id });
      const changed = await identityModel.revokeRecoveryCredential(
        account.account_id,
        'passphrase',
        connection
      );
      await identityModel.appendAuditEvent({
        connection,
        eventType: 'admin_passphrase_revoked',
        actorPersonId: req.authAccount.personId,
        targetPersonId: account.person_id,
        accountId: account.account_id,
        organizationId: req.authContext.organizationId,
        contextId: req.authContext.contextId,
        requestId: req.requestId,
        ip: req.ip,
        outcome: changed ? 'success' : 'not_found',
        detail: { method: 'passphrase' }
      });
      return changed;
    });
    return res.json({ status: revoked ? 'success' : 'not_found' });
  } catch (error) {
    return sendError(req, res, error);
  }
});

router.post('/auth/recovery/start', async (req, res) => {
  try {
    const bootstrapId = unifiedAuth.bootstrapIdFromRequest(req);
    const result = await identityModel.startRecovery(bootstrapId, {
      name: req.body && req.body.name,
      studentId: req.body && req.body.studentId,
      organizationId: req.body && req.body.organizationId
    }, metadata(req));
    return res.json(await withSystemTimezone({
      status: 'accepted',
      recoveryRequestId: result.recoveryRequestId,
      message: localeCopy.copy_d8ee19964e
    }));
  } catch (error) {
    return sendError(req, res, error);
  }
});

router.post('/auth/recovery/complete', async (req, res) => {
  try {
    const bootstrapId = unifiedAuth.bootstrapIdFromRequest(req);
    const method = safeString(req.body && req.body.method);
    if (!['recovery_code', 'passphrase'].includes(method)) {
      throw new identityModel.IdentityError('invalid_params', localeCopy.copy_6267781771, 400);
    }
    const account = await identityModel.completeRecoveryWithCredential(
      bootstrapId,
      req.body && req.body.recoveryRequestId,
      method,
      req.body && req.body.credential,
      metadata(req)
    );
    const result = await unifiedAuth.createAuthenticatedSession(account, { identityModel: req.body && req.body.identityModel }, metadata(req));
    if (account.rotatedRecoveryCode) result.recoveryCode = account.rotatedRecoveryCode;
    return res.json(result);
  } catch (error) {
    return sendError(req, res, error);
  }
});

router.get('/admin/auth/claims', async (req, res) => {
  try {
    const actor = await requireAdminPermission(req, 'auth.identity.verify');
    const orgId = governanceOrganization(actor, req.query && req.query.organizationId);
    const rows = await identityModel.listClaims(orgId, { limit: req.query && req.query.limit, exactOrganization: Boolean(actor.authorizeGovernance) });
    return res.json({ status: 'success', list: await scopedGovernanceRows(actor, rows) });
  } catch (error) {
    return sendError(req, res, error);
  }
});

router.post('/admin/auth/claims', async (req, res) => {
  try {
    const actor = await requireAdminPermission(req, 'auth.identity.verify');
    const action = safeString(req.body && req.body.action) || 'list';
    if (action === 'list') {
      const orgId = governanceOrganization(actor, req.body && req.body.organizationId);
      const rows = await identityModel.listClaims(orgId, { limit: req.body && req.body.limit, exactOrganization: Boolean(actor.authorizeGovernance) });
      return res.json({ status: 'success', list: await scopedGovernanceRows(actor, rows) });
    }
    if (action === 'eligible') {
      const orgId = governanceOrganization(actor, req.body && req.body.organizationId);
      const rows = await identityModel.listEligibleInitialInvitePeople(orgId, req.body || {});
      return res.json({ status: 'success', list: await scopedGovernanceRows(actor, rows) });
    }
    if (action === 'issue_invites') {
      const orgId = governanceOrganization(actor, req.body && req.body.organizationId);
      const results = await identityModel.issueInitialInvites(
        req.body && req.body.personIds,
        orgId,
        actor,
        metadataWithHours(req)
      );
      return res.json({ status: 'success', issued: results, message: localeCopy.copy_bf3336af0d });
    }
    if (action === 'revoke_invites') {
      const orgId = governanceOrganization(actor, req.body && req.body.organizationId);
      const result = await identityModel.revokeInitialInvites(req.body && req.body.personIds, orgId, actor, metadata(req));
      return res.json({ status: 'success', revoked: result.revoked });
    }
    if (action === 'issue_code') {
      const result = await identityModel.issueVerificationCode(
        req.body && req.body.claimId,
        actor,
        metadataWithHours(req)
      );
      return res.json({
        status: 'success',
        verificationCode: result.code,
        expiresInHours: result.expiresInHours,
        message: localeCopy.copy_c4ce58e425
      });
    }
    if (action === 'issue_codes') {
      const claimIds = Array.isArray(req.body && req.body.claimIds)
        ? req.body.claimIds.map(safeString).filter(Boolean).slice(0, 50)
        : [];
      const results = await identityModel.issueVerificationCodes(claimIds, actor, metadataWithHours(req));
      return res.json({
        status: 'success',
        issued: results.map((result) => ({
          claimId: result.claimId,
          verificationCode: result.code,
          expiresInHours: result.expiresInHours
        })),
        message: localeCopy.copy_78aaa917be
      });
    }
    if (action === 'revoke_codes') {
      const claimIds = Array.isArray(req.body && req.body.claimIds)
        ? req.body.claimIds.map(safeString).filter(Boolean).slice(0, 50)
        : [];
      const revokedClaimIds = await identityModel.revokeVerificationCodes(
        claimIds,
        actor,
        metadata(req)
      );
      return res.json({ status: 'success', revokedClaimIds });
    }
    throw new identityModel.IdentityError('invalid_action', localeCopy.copy_e6669be1f4, 400);
  } catch (error) {
    return sendError(req, res, error);
  }
});

router.get('/admin/auth/recoveries', async (req, res) => {
  try {
    const actor = await requireAdminPermission(req, 'auth.accounts.recover');
    const orgId = governanceOrganization(actor, req.query && req.query.organizationId);
    const rows = await identityModel.listRecoveryRequests(orgId, { limit: req.query && req.query.limit, exactOrganization: Boolean(actor.authorizeGovernance) });
    return res.json({ status: 'success', list: await scopedGovernanceRows(actor, rows) });
  } catch (error) {
    return sendError(req, res, error);
  }
});

router.post('/admin/auth/recoveries', async (req, res) => {
  try {
    const action = safeString(req.body && req.body.action) || 'list';
    const actor = action === 'list' || action === 'eligible_accounts'
      ? await requireAdminPermission(req, 'auth.accounts.recover') : null;
    if (action === 'list') {
      const orgId = governanceOrganization(actor, req.body && req.body.organizationId);
      const rows = await identityModel.listRecoveryRequests(orgId, { limit: req.body && req.body.limit, exactOrganization: Boolean(actor.authorizeGovernance) });
      return res.json({ status: 'success', list: await scopedGovernanceRows(actor, rows) });
    }
    if (action === 'eligible_accounts') {
      const orgId = governanceOrganization(actor, req.body && req.body.organizationId);
      const rows = await scopedGovernanceRows(actor, await identityModel.listEligibleRecoveryAccounts(orgId, req.body || {}));
      return res.json({ status: 'success', list: rows.map((row) => ({
        accountId: safeString(row.account_id), personId: safeString(row.person_id), name: safeString(row.name),
        studentId: safeString(row.student_id), accountStatus: safeString(row.status),
        hasActiveBinding: Boolean(row.has_active_binding), hasRecoveryCode: Boolean(row.has_recovery_code)
      })) });
    }
    if (action === 'issue_codes') {
      const globalActor = await requireAdminPermission(req, 'auth.accounts.global_manage');
      if (!globalActor.unifiedAuthorization) await requireAdminPermission(req, 'auth.accounts.recover');
      const orgId = governanceOrganization(globalActor, req.body && req.body.organizationId);
      const results = await identityModel.issueAdminRecoveryCodes(
        req.body && req.body.accountIds,
        orgId,
        globalActor,
        metadata(req)
      );
      return res.json({ status: 'success', issued: results, message: localeCopy.copy_2e445c9710 });
    }
    if (action === 'revoke_codes') {
      const globalActor = await requireAdminPermission(req, 'auth.accounts.global_manage');
      if (!globalActor.unifiedAuthorization) await requireAdminPermission(req, 'auth.accounts.recover');
      const orgId = governanceOrganization(globalActor, req.body && req.body.organizationId);
      const result = await identityModel.revokeAdminRecoveryCodes(
        req.body && req.body.accountIds,
        orgId,
        globalActor,
        metadata(req)
      );
      return res.json({ status: 'success', revoked: result.revoked });
    }
    if (action === 'approve') {
      const globalActor = await requireAdminPermission(req, 'auth.accounts.global_manage');
      if (!globalActor.unifiedAuthorization) await requireAdminPermission(req, 'auth.accounts.recover');
      await identityModel.approveRecovery(
        req.body && req.body.recoveryRequestId,
        globalActor,
        metadata(req)
      );
      return res.json({ status: 'success', message: localeCopy.copy_cbea0ead4a });
    }
    throw new identityModel.IdentityError('invalid_action', localeCopy.copy_e6669be1f4, 400);
  } catch (error) {
    return sendError(req, res, error);
  }
});

router.post('/admin/auth/accounts', async (req, res) => {
  try {
    const action = safeString(req.body && req.body.action) || 'list';
    if (action === 'list') {
      const actor = await requireAdminPermission(req, 'auth.accounts.recover');
      const orgId = governanceOrganization(actor, req.body && req.body.organizationId);
      const rows = await scopedGovernanceRows(actor, await identityModel.listAccounts(orgId,
        { limit: req.body && req.body.limit, search: req.body && req.body.search }));
      return res.json({
        status: 'success',
        list: rows.map((row) => ({
          accountId: safeString(row.account_id),
          personId: safeString(row.person_id),
          name: safeString(row.name),
          studentId: safeString(row.student_id),
          accountStatus: safeString(row.status),
          hasActiveBinding: Boolean(row.has_active_binding),
          hasRecoveryCode: Boolean(row.has_recovery_code),
          isSuperAdmin: Boolean(row.is_super_admin),
          verifiedAt: row.verified_at,
          recoveryRequiredAt: row.recovery_required_at
        }))
      });
    }
    if (action === 'freeze' || action === 'unfreeze') {
      const globalActor = await requireAdminPermission(req, 'auth.accounts.global_manage');
      // 旧管理身份仍须同时具备恢复和全局管理权限。统一授权按冻结操作单独校验。
      if (!globalActor.unifiedAuthorization) await requireAdminPermission(req, 'auth.accounts.recover');
      const result = await identityModel.setAccountFrozen(
        req.body && req.body.personId,
        action === 'freeze',
        globalActor,
        metadata(req)
      );
      return res.json({
        status: 'success',
        accountStatus: result.status,
        message: action === 'freeze' ? personnelCopy.accountFrozen : personnelCopy.accountUnfrozen
      });
    }
    throw new identityModel.IdentityError('invalid_action', localeCopy.copy_e6669be1f4, 400);
  } catch (error) {
    return sendError(req, res, error);
  }
});

router.get('/admin/auth/policy', async (req, res) => {
  try {
    const actor = await requireAdminPermission(req, 'auth.policy.manage');
    const policy = await identityModel.getPolicy();
    if (actor.recheckGovernance) await actor.recheckGovernance();
    return res.json({ status: 'success', policy });
  } catch (error) {
    return sendError(req, res, error);
  }
});

router.post('/admin/auth/policy', async (req, res) => {
  try {
    const actor = await requireAdminPermission(req, 'auth.policy.manage');
    if (safeString(req.body && req.body.action) === 'get') {
      const policy = await identityModel.getPolicy();
      if (actor.recheckGovernance) await actor.recheckGovernance();
      return res.json({ status: 'success', policy });
    }
    const policy = await identityModel.savePolicy(req.body || {}, actor);
    return res.json({ status: 'success', policy });
  } catch (error) {
    return sendError(req, res, error);
  }
});

router.post('/admin/auth/audit', async (req, res) => {
  try {
    const actor = await requireAdminPermission(req, 'auth.accounts.audit');
    const orgId = governanceOrganization(actor, req.body && req.body.organizationId);
    const rows = await identityModel.listAuditEvents(orgId || actor.organizationId, req.body && req.body.limit);
    if (actor.recheckGovernance) await actor.recheckGovernance();
    return res.json(await withSystemTimezone({
      status: 'success',
      list: rows.map((row) => ({
        id: safeString(row.id),
        eventType: safeString(row.event_type),
        actorName: safeString(row.actor_name),
        targetName: safeString(row.target_name),
        organizationId: safeString(row.organization_id),
        outcome: safeString(row.outcome),
        createdAt: row.created_at
      }))
    }));
  } catch (error) {
    return sendError(req, res, error);
  }
});

module.exports = router;
