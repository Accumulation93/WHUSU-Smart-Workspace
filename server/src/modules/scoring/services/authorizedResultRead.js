'use strict';

const copy = require('../../../locales/zh-CN/generated/modules/scoring/routes/results');
const { safeString } = require('../../../utils/helpers');
const requestWork = require('../../../utils/requestWork');

// 暂存一次 JSON 响应，在发送前重新核对会话和授权版本；旧权限路径保持原调用方式。
function authorizedResultRead(action, handler, { allowDetailScope = false } = {}) {
  return async function read(req, res) {
    const reference = req.unifiedAuthorization?.reference;
    if (!reference || !req.body?.activityId) return handler(req, res);
    try {
      await require('./submissionQueue').waitForSubmissions(reference.organizationId, safeString(req.body.activityId));
      const attempts = action === 'read' ? 2 : 1;
      const detail = allowDetailScope && action === 'read' && safeString(req.body.dataType);
      const scope = detail === 'targetRecords' ? { targetId: safeString(req.body.targetId) }
        : detail === 'recordDetail' ? { recordId: safeString(req.body.recordId) }
          : detail === 'scorerTargets' ? { scorerKey: safeString(req.body.scorerKey) } : null;
      for (let attempt = 0; attempt < attempts; attempt++) {
        // 只读查询可按新记录重算一次。重新鉴权，且不复用上次请求内的名单、规则或任务。
        if (attempt) {
          await req.scoringAccess.waitForWrites();
          requestWork.getState()?.memo.clear();
        }
        req.scoringAccess = await require('../models/resultAuthorization').read(reference, safeString(req.body.activityId), action, scope);
        let payload, status = 200;
        const response = {
          json(value) { if (payload !== undefined) throw Object.assign(new Error(copy.copy_f048be09ae), { code: 'duplicate_scoring_response' }); payload = value; return value; },
          status(value) { status = value; return response; }
        };
        await handler(req, response);
        if (payload === undefined) throw Object.assign(new Error(copy.copy_f048be09ae), { code: 'missing_scoring_response' });
        const unchanged = await req.scoringAccess.confirm();
        if (unchanged) return res.status(status).json(payload);
        if (status === 403 || payload?.status === 'forbidden') {
          return res.status(403).json({ status: 'forbidden', message: copy.copy_f048be09ae });
        }
      }
      return res.status(409).json({ status: 'results_changed' });
    } catch (error) {
      if (error.code === 'authorization_forbidden') return res.status(403).json({ status: 'forbidden', message: copy.copy_f048be09ae });
      req.logger?.error('Authorized scoring read failed', { error: error.code || error.message });
      return res.status(500).json({ status: 'error', message: copy.copy_c59ab1ce4a });
    }
  };
}

module.exports = { authorizedResultRead };
