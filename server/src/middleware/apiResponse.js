'use strict';

const { fallbackForStatus, protocolResponse } = require('../utils/publicMessage');
const { clientType } = require('./clientVersion');

// 这些状态指引用户完成自己的登录、找回或角色切换，不能当作业务权限失败。
const sessionActions = new Set([
  'origin_not_allowed', 'context_forbidden', 'org_access_denied', 'org_context_required',
  'no_context', 'account_frozen', 'method_disabled', 'claim_paused', 'claim_forbidden',
  'self_freeze_forbidden', 'self_approval_forbidden'
]);
const legacyDenials = new Set([
  'admin_role_required', 'permission_denied', 'organization_forbidden', 'authorization_forbidden',
  'forbidden', 'no_permission'
]);
// 旧接口用 forbidden 表达已获授权操作的业务限制。保留原有处置流程。
const businessRestrictions = new Set([
  'self_profile_form_changed', 'organization_is_default', 'objective_template_locked', 'scoring_template_referenced'
]);

function apiResponse(req, res, next) {
  const sendJson = res.json.bind(res);
  res.json = function(body) {
    if (req.timedOut && res.writableEnded) return res;
    const format = req.get('X-Response-Format');
    const status = body?.status;
    const legacyDenied = res.statusCode === 200 && legacyDenials.has(status)
      && !(status === 'forbidden' && businessRestrictions.has(body.code));

    if (res.statusCode === 403 && sessionActions.has(status)) {
      res.setHeader('Cache-Control', 'no-store');
      body = { status, message: body.message };
    } else if (res.statusCode === 403 || legacyDenied) {
      // 未匹配和缺少权限使用相同的 HTTP 状态和响应，不转发业务字段。
      res.status(403);
      res.setHeader('Cache-Control', 'no-store');
      body = { status: 'forbidden', message: fallbackForStatus('forbidden') };
      // 已发布的小程序有两种拒绝处理：导入回执作废预览，其他请求清空旧授权。
      // 只根据客户端自己提交的回执格式适配，已注册和未注册的路径使用同一判断。
      if (format === 'codes-v1' && clientType(req) !== 'web') {
        const receipt = req.body?.requestId;
        body.code = typeof receipt === 'string' && receipt.startsWith('imp_')
          ? 'permission_denied' : 'authorization_forbidden';
      }
    } else if (res.statusCode === 401 && status === 'auth_failed') {
      res.setHeader('Cache-Control', 'no-store');
      body = { status, message: fallbackForStatus(status) };
    }
    if (body && typeof body === 'object' && !Array.isArray(body) && !body.requestId) {
      body.requestId = req.requestId || '';
    }
    return sendJson(protocolResponse(body, format));
  };
  next();
}

function unmatchedRequest(req, res) {
  // 认证已在路由前完成。日志仍记录 not_found，外部无法从拒绝正文判断路由是否注册。
  return res.status(req.authAccount ? 403 : 404).json({
    status: 'not_found', message: fallbackForStatus('not_found')
  });
}

module.exports = { apiResponse, unmatchedRequest };
