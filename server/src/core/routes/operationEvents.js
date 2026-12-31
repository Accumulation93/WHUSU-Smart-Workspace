'use strict';

const router = require('express').Router();
const { referenceFromRequest } = require('../services/authorizationReference');
const { orgStorage } = require('../../utils/orgContext');

const fixed = new Map([
  ['enter', 'page_show'], ['leave', 'page_hide'], ['showDialog', 'change'],
  ['confirmDialog', 'confirm'], ['cancelDialog', 'cancel'],
  ['requestRejected', 'failure'], ['networkFailure', 'failure']
]);
const interactive = new Set(['tap', 'change', 'confirm', 'cancel']);
const keys = ['eventId', 'at', 'kind', 'page', 'action'];

// 清单随小程序构建生成。缺失或不完整时仅暂停上报，不能放宽为任意字符串或阻断主服务启动。
function loadCatalog() {
  try {
    const { pages, actions } = require('../../config/operationActions.json');
    if (!Array.isArray(pages) || !pages.length || !Array.isArray(actions) || !actions.length
      || !pages.every(value => typeof value === 'string' && value.length <= 96
        && /^[A-Za-z0-9_-]+(?:\/[A-Za-z0-9_-]+)*$/.test(value))
      || !actions.every(value => typeof value === 'string' && value.length <= 64 && /^[A-Za-z_$][\w$]*$/.test(value))) return null;
    const allowed = new Set(actions);
    for (const action of fixed.keys()) if (!allowed.has(action)) return null;
    return { pages: new Set(pages), actions: allowed };
  } catch {
    return null;
  }
}

const catalog = loadCatalog();
const accounts = new Map();
const seen = new Map();
const MINUTE = 60000;
let secondEnds = 0, requests = 0;

// 全局中间件已按来源地址和路径限频。此处再限制每个进程内的账号和总量，避免日志挤占业务数据库。
function waitSeconds(accountId, now) {
  if (now >= secondEnds) {
    secondEnds = now + 1000;
    requests = 0;
  }
  if (++requests > 120) return 1;
  let bucket = accounts.get(accountId);
  if (!bucket || bucket.end <= now) {
    accounts.delete(accountId);
    if (accounts.size >= 4096) {
      const oldest = accounts.keys().next().value;
      if (accounts.get(oldest).end > now) return 1;
      accounts.delete(oldest);
    }
    bucket = { end: now + MINUTE, count: 0 };
    accounts.set(accountId, bucket);
  }
  return ++bucket.count > 60 ? Math.ceil((bucket.end - now) / 1000) : 0;
}

function eventAllowed(item, now) {
  if (!item || typeof item !== 'object' || Array.isArray(item)
    || Object.keys(item).length !== keys.length || !keys.every(key => Object.hasOwn(item, key))) return false;
  const { eventId, at, kind, page, action } = item;
  if (!Number.isSafeInteger(at) || at < now - 1440 * MINUTE || at > now + 5 * MINUTE
    || typeof eventId !== 'string' || !/^mp-[a-z0-9]{8,10}-[a-z0-9]{8}-[0-9]{1,10}$/.test(eventId)
    || !eventId.startsWith('mp-' + at.toString(36) + '-')
    || !catalog.pages.has(page) || !catalog.actions.has(action)) return false;
  return fixed.has(action) ? fixed.get(action) === kind : interactive.has(kind);
}

router.post('/operationEvents', (req, res) => {
  const reference = referenceFromRequest(req);
  if (!reference || req.authTokenSource !== 'header'
    || reference.organizationId !== orgStorage.getStore()) return res.status(403).json({ status: 'forbidden' });
  const now = Date.now();
  const { accountId, organizationId, contextId } = reference;
  const wait = waitSeconds(accountId, now);
  if (wait) return res.set('Retry-After', String(wait)).status(429).json({ status: 'rate_limited' });
  if (!catalog) return res.status(503).json({ status: 'unavailable' });
  const body = req.body;
  if (!req.is('application/json') || req.originalUrl.includes('?') || !body
    || !Object.hasOwn(body, 'events') || Object.keys(body).length !== 1
    || !Array.isArray(body.events) || !body.events.length || body.events.length > 16
    || !body.events.every(item => eventAllowed(item, now))) return res.status(400).json({ status: 'invalid_params' });

  // 同一工作角色的近期事件尽力去重。入队前不写入去重表，客户端事件始终是自报事实。
  const scope = JSON.stringify([accountId, organizationId, contextId, req.authContext.role]);
  const batch = new Map();
  for (const { eventId, at, kind, page, action } of body.events) {
    const key = scope + eventId;
    if (seen.get(key) > now || batch.has(key)) continue;
    batch.set(key, { eventId, at, kind, page, action });
  }
  if (batch.size) {
    let accepted = false;
    try {
      accepted = require('../../utils/operationContext').recordUi([...batch.values()]) === true;
    } catch {
      // 记录器不可用时不回显异常或上报内容。
    }
    if (!accepted) return res.status(503).json({ status: 'unavailable' });
    for (const key of batch.keys()) {
      seen.delete(key);
      if (seen.size >= 8192) seen.delete(seen.keys().next().value);
      seen.set(key, now + 5 * MINUTE);
    }
  }
  return res.json({ status: 'success', accepted: batch.size });
});

module.exports = router;
