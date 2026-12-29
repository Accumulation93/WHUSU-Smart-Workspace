const RECEIPT_KEY = '__pendingNotificationNavigationReceipt';
const RETRY_KEY = '__pendingNotificationReadRetry';
const RECEIPT_TTL_MS = 2 * 60 * 1000;
const CLOCK_SKEW_MS = 10 * 1000;

function appGlobalData() {
  if (typeof getApp !== 'function') return null;
  try {
    const app = getApp();
    if (!app) return null;
    if (!app.globalData || typeof app.globalData !== 'object') app.globalData = {};
    return app.globalData;
  } catch (_) {
    return null;
  }
}

function matchesTarget(item, session) {
  return (!item.organizationId || item.organizationId === session.orgId)
    && (!item.contextId || item.contextId === session.contextId);
}

function activatedSession(item, session) {
  if (!matchesTarget(item, session)) {
    const error = new Error();
    error.status = 'context_forbidden';
    throw error;
  }
  return session;
}

function stage(item, snapshot) {
  const source = item || {};
  const session = snapshot || {};
  const data = appGlobalData();
  if (!data || !source.id || !source.organizationId || !source.targetUrl || !session.contextId || !matchesTarget(source, session)) {
    return false;
  }
  data[RECEIPT_KEY] = {
    id: String(source.id),
    organizationId: String(source.organizationId),
    targetUrl: String(source.targetUrl),
    contextId: String(session.contextId),
    role: String(session.role || ''),
    version: session.version,
    stagedAt: Date.now()
  };
  return true;
}

function clear(expectedId) {
  const data = appGlobalData();
  if (!data || !data[RECEIPT_KEY]) return;
  if (expectedId && String(data[RECEIPT_KEY].id || '') !== String(expectedId)) return;
  delete data[RECEIPT_KEY];
}

function take(targetUrl, snapshot) {
  const data = appGlobalData();
  if (!data || !data[RECEIPT_KEY]) return null;
  const receipt = data[RECEIPT_KEY];
  delete data[RECEIPT_KEY];
  const session = snapshot || {};
  const stagedAt = Number(receipt.stagedAt);
  const age = Date.now() - stagedAt;
  if (!Number.isFinite(stagedAt) || age < -CLOCK_SKEW_MS || age > RECEIPT_TTL_MS) return null;
  if (String(receipt.targetUrl || '') !== String(targetUrl || '')) return null;
  if (String(receipt.contextId || '') !== String(session.contextId || '')) return null;
  if (String(receipt.organizationId || '') !== String(session.orgId || '')) return null;
  if (receipt.role && String(receipt.role) !== String(session.role || '')) return null;
  if (receipt.version !== session.version) return null;
  return receipt;
}

// 审核、借用和公示须等对应内容真正可读。通道只属于本次导航，同一页面重试最多回执一次。
function whenOpened(item, result, confirm) {
  if (!item || item.isRead) return;
  const target = String(item.targetUrl || '');
  const path = target.split('?')[0];
  const publication = path === '/subpackages/workspace/pages/home/home'
    && /[?&]subApp=scoring(?:&|$)/.test(target) && /[?&]tab=results(?:&|$)/.test(target);
  const submission = path === '/subpackages/audit/pages/submissionDetail/submissionDetail';
  if (!publication && !submission && path !== '/subpackages/venue/pages/myVenueBookings/myVenueBookings') {
    confirm(item);
    return;
  }
  const channel = result && result.eventChannel;
  if (!channel || typeof channel.once !== 'function') return;
  const session = require('./orgSession');
  const snapshot = session.getSnapshot();
  if (!matchesTarget(item, snapshot)) return;
  const started = Date.now();
  const match = publication ? target.match(/[?&]activityId=([^&]+)/)
    : submission ? target.match(/[?&]id=([^&]+)/) : target.match(/[?&](?:bookingId|id)=([^&]*)/);
  if ((publication || submission) && !match) return;
  let expected = '';
  try { if (match) expected = decodeURIComponent(match[1]); } catch (_) { return; }
  const event = publication ? 'scoringPublicationOpened' : submission ? 'auditSubmissionOpened' : 'venueBookingOpened';
  channel.once(event, function(openedId) {
    if (expected !== openedId) return;
    if (Date.now() - started <= RECEIPT_TTL_MS && session.isCurrent(snapshot)) confirm(item);
  });
}

// 详情已打开但写入结果不明时，仅在本次登录、本工作角色短时重试。旧存储没有身份信息，不能重放。
function pendingReads(snapshot, create) {
  const data = appGlobalData();
  if (!data || !snapshot.contextId || !snapshot.version) return null;
  const key = JSON.stringify([snapshot.orgId, snapshot.role, snapshot.contextId, snapshot.version]);
  if (data[RETRY_KEY] && data[RETRY_KEY].key !== key) delete data[RETRY_KEY];
  if (!data[RETRY_KEY] && create) data[RETRY_KEY] = { key, entries: [] };
  const pending = data[RETRY_KEY];
  if (pending) pending.entries = pending.entries.filter(row => row.expires > Date.now());
  return pending;
}

async function confirmRead(item, session, callFunction, onFailure) {
  const snapshot = session.getSnapshot();
  if (!item || !item.id || item.isRead || !matchesTarget(item, snapshot)) return false;
  const organizationId = item.organizationId || snapshot.orgId;
  let result;
  try {
    result = await callFunction({ name: 'markNotificationRead', data: { id: item.id, organizationId } });
  } catch (error) {
    result = error;
  }
  if (!session.isCurrent(snapshot)) return false;
  const done = result && result.status === 'success';
  const unavailable = result && (result.silent || ['not_found', 'forbidden', 'auth_failed', 'org_access_denied',
    'invalid_params', 'request_cancelled'].includes(result.status));
  const pending = pendingReads(snapshot, !done && !unavailable);
  const queued = pending && pending.entries.find(row => row.id === item.id);
  if (done || unavailable) {
    if (queued) pending.entries = pending.entries.filter(row => row.id !== item.id);
    return !!done;
  }
  if (!queued) {
    if (pending) pending.entries.push({ id: item.id, organizationId, contextId: snapshot.contextId,
      expires: Date.now() + RECEIPT_TTL_MS });
    if (onFailure) onFailure();
  }
  return false;
}

async function retryPendingReads(session, callFunction) {
  const snapshot = session.getSnapshot();
  const pending = pendingReads(snapshot, false);
  if (!pending || pending.retrying || !pending.entries.length) return false;
  pending.retrying = true;
  let changed = false;
  try {
    for (const row of pending.entries.slice()) {
      if (!session.isCurrent(snapshot)) return false;
      if (row.expires > Date.now() && await confirmRead(row, session, callFunction)) changed = true;
    }
    return changed && session.isCurrent(snapshot);
  } finally { pending.retrying = false; }
}

module.exports = { activatedSession, stage, clear, take, whenOpened, confirmRead, retryPendingReads };
