const localeCopy = require('../locales/zh-CN/generated/middleware/adminPermission');
const { getCurrentOrgId } = require('../utils/orgContext');
const { ROUTE_RULES, loadEffectivePermissions, hasAnyPermission } = require('../core/services/adminPermissions');
const { resolveCurrentAdmin } = require('../core/services/adminRequestContext');
const { markReason } = require('../utils/operationContext');

async function adminPermissionMiddleware(req, res, next) {
  const routePath = req.path.startsWith('/api/') ? req.path.slice(4) : req.path;
  const rule = ROUTE_RULES.get(routePath);
  if (!rule) return next();

  {
    try {
      const orgId = req.authContext && req.authContext.organizationId;
      if (await require('../core/models/authorizationBusinessRoute').isEnforced(routePath, orgId)) {
        if (!require('../core/models/authorizationBusinessRoute').isAdapted(routePath)) {
          markReason('authorization_route_not_adapted');
          return res.status(403).json({ status: 'forbidden', message: localeCopy.copy_b0eb464235 });
        }
        const { referenceFromRequest } = require('../core/services/authorizationManagement');
        const reference = referenceFromRequest(req);
        if (!reference) {
          markReason('authorization_reference_missing');
          return res.status(403).json({ status: 'forbidden', message: localeCopy.copy_b0eb464235 });
        }
        req.unifiedAuthorization = { reference };
        return next();
      }
    } catch (error) {
      markReason('authorization_check_failed');
      req.logger.error('Unified business authorization check failed', { error: error.code || error.message, path: routePath });
      return res.status(500).json({ status: 'error', message: localeCopy.copy_e58fa637eb });
    }
  }

  const selectedRole = String(req.authContext && req.authContext.role || '').toLowerCase();
  if (selectedRole !== 'admin') {
    if (selectedRole === 'user' && rule.allowUserRole) return next();
    return res.status(403).json({
      status: 'admin_role_required',
      message: localeCopy.copy_278fb8d3d0
    });
  }

  try {
    const admin = await resolveCurrentAdmin(req);
    if (!admin) {
      markReason('active_admin_unavailable');
      return res.status(403).json({ status: 'forbidden', message: localeCopy.copy_b0eb464235 });
    }
    const orgId = await getCurrentOrgId();
    const effective = await loadEffectivePermissions(admin, orgId);
    if (!hasAnyPermission(effective, rule.anyOf)) {
      return res.status(403).json({
        status: 'permission_denied',
        permissionKey: rule.anyOf[0] || '',
        message: localeCopy.copy_9a6b810f66
      });
    }
    req.admin = admin;
    req.adminPermissions = effective;
    return next();
  } catch (error) {
    markReason('permission_check_failed');
    req.logger.error('Admin permission check failed', { error: error.message, path: routePath });
    return res.status(500).json({ status: 'error', message: localeCopy.copy_e58fa637eb });
  }
}

module.exports = { adminPermissionMiddleware };
