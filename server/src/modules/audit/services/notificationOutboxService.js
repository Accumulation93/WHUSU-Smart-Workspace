const localeCopy = require('../../../locales/zh-CN/generated/modules/audit/services/notificationOutboxService');
const { generateId, safeString } = require('../../../utils/helpers');
const { orgStorage } = require('../../../utils/orgContext');
const notificationModel = require('../models/notification');
const outboxModel = require('../models/notificationOutbox');
const messageDataModel = require('../models/messageData');
const { getUserScoringTask } = require('../../scoring/services/scoringTaskService');
const todoAuthorization = require('../models/todoAuthorization');
const { targetResource } = require('../../scoring/models/participationAuthorization');
const { logger } = require('../../../utils/logger');
const requestWork = require('../../../utils/requestWork');
const RECIPIENT_BATCH_SIZE = 32;
const BATCH_CONCURRENCY = 2;
const WORKERS_PER_BATCH = 4;

async function forEachConcurrent(items, concurrency, worker) {
  const source = Array.isArray(items) ? items : [];
  let nextIndex = 0;
  let failure;
  const runners = Array.from(
    { length: Math.min(Math.max(1, concurrency), source.length) },
    async () => {
      while (nextIndex < source.length) {
        const currentIndex = nextIndex;
        nextIndex += 1;
        try {
          await worker(source[currentIndex], currentIndex);
        } catch (error) {
          // 先收完本次在途查询，再允许出箱重试。
          nextIndex = source.length;
          failure = { error };
        }
      }
    }
  );
  await Promise.all(runners);
  if (failure) throw failure.error;
}

// 最多两组同时读完成情况，每组四个收件人并行，合计仍不超过原来的八个。
function forEachRecipientBatch(users, handle) {
  const groups = [];
  for (let start = 0; start < users.length; start += RECIPIENT_BATCH_SIZE) {
    groups.push(users.slice(start, start + RECIPIENT_BATCH_SIZE));
  }
  return forEachConcurrent(groups, BATCH_CONCURRENCY, handle);
}

function parsePayload(raw) {
  if (!raw) throw new Error('notification_payload_missing');
  if (typeof raw === 'object' && !Array.isArray(raw)) return raw;
  try {
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      throw new Error('notification_payload_invalid');
    }
    return parsed;
  } catch (_) {
    throw new Error('notification_payload_invalid');
  }
}

function buildRecipient(job, recipientType, recipientId, payload) {
  if (recipientType !== 'user' && recipientType !== 'admin') {
    throw new Error('notification_recipient_invalid');
  }
  const eventKey = job.event_key + ':' + recipientType + ':' + recipientId;
  return {
    id: generateId(),
    orgId: job.org_id,
    recipientType,
    recipientId,
    eventKey,
    type: payload.type || job.event_type,
    title: payload.title || localeCopy.copy_0f9674b985,
    description: payload.description || '',
    category: payload.category || 'system',
    targetType: payload.targetType || '',
    targetId: payload.targetId || '',
    targetUrl: payload.targetUrl || ''
  };
}

async function processScoringRecipients(job, payload) {
  const activityId = safeString(payload.targetId || (payload.activity && payload.activity.id));
  if (!activityId) throw new Error('notification_payload_invalid');
  const activity = await messageDataModel.getScoringActivityForEvent(activityId, job.org_id);
  // 延迟/重试投递必须读取原活动的当前状态，不能套用旧载荷或误发新活动。
  if (!activity || activity.is_paused) return;
  const pending = new Map();
  await requestWork.run(async () => {
    requestWork.getState().readOnly = true;
    const users = await messageDataModel.listBoundUsersInOrg(job.org_id);
    const permissions = await todoAuthorization.prepareRelatedAssignments(job.org_id, users.map(user => user.assignment_id));
    // 逐批释放已交记录，失败时仍不发送任何不完整的名单。
    await forEachRecipientBatch(users, async group => {
      const batch = { assignmentIds: group.map(user => user.assignment_id) };
      await forEachConcurrent(group, WORKERS_PER_BATCH, async (user) => {
        const permission = permissions.get(user.assignment_id);
        if (!permission || permission.personId !== user.person_id) return;
        const actor = { type: 'user', id: user.id, personId: user.person_id, assignmentId: user.assignment_id };
        const task = await getUserScoringTask(user, activity, null, actor, target => permission.allowed(targetResource(target, job.org_id)), batch);
        if (!task || task.pendingCount <= 0) return;
        const previous = pending.get(user.id);
        pending.set(user.id, { user, activityId: task.activity.id, count: task.pendingCount + (previous ? previous.count : 0) });
      });
    });
  });
  const items = Array.from(pending.values()).map(({ user, activityId, count }) => buildRecipient(job, 'user', user.id, Object.assign({}, payload, {
    targetId: safeString(activityId),
    description: payload.description || (localeCopy.copy_50fc130639 + count + localeCopy.copy_67a5467bc2)
  })));
  await notificationModel.batchCreate(items);
}

async function processPublicationRecipients(job, payload) {
  const ids = await messageDataModel.listPublicationRecipients(payload.publicationId, job.org_id);
  await notificationModel.batchCreate([...new Set(ids)].map(id => buildRecipient(job, 'user', id, payload)));
}

async function processJob(job) {
  const payload = parsePayload(job.payload_json);
  await orgStorage.run(job.org_id, async () => {
    if (job.event_type === 'score_activity_started' || job.event_type === 'score_deadline_24h') {
      await processScoringRecipients(job, payload);
    } else if (job.event_type === 'score_results_published') {
      await processPublicationRecipients(job, payload);
    } else if (job.recipient_type && job.recipient_id) {
      await notificationModel.batchCreate([buildRecipient(job, job.recipient_type, job.recipient_id, payload)]);
    } else {
      throw new Error(localeCopy.copy_6d05068b26);
    }
  });
}

async function processBatch(limit) {
  const jobs = await outboxModel.claimBatch(limit);
  let completed = 0;
  for (const job of jobs) {
    try {
      await processJob(job);
      await outboxModel.markDone(job.id);
      completed += 1;
    } catch (error) {
      const failed = await outboxModel.markFailed(job.id, error);
      logger.error('Notification outbox job failed', {
        event: failed.status === 'dead' ? 'notification.dead_letter' : 'notification.retry_scheduled',
        jobId: job.id,
        eventType: job.event_type,
        organizationId: job.org_id,
        attempts: Number(failed.attempts || job.attempts || 0),
        error: error.message
      });
    }
  }
  return { claimed: jobs.length, completed };
}

module.exports = { processBatch, processJob, forEachConcurrent, forEachRecipientBatch };
