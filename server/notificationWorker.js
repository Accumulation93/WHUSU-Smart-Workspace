process.umask(0o077);

require('dotenv').config();
const pool = require('./src/config/db');
const copy = require('./src/locales/zh-CN/notificationWorker');
const { verifySchemaContract } = require('./src/utils/schemaContract');
const outboxModel = require('./src/modules/audit/models/notificationOutbox');
const notificationModel = require('./src/modules/audit/models/notification');
const messageDataModel = require('./src/modules/audit/models/messageData');
const outboxService = require('./src/modules/audit/services/notificationOutboxService');
const requestDeduplication = require('./src/utils/requestDeduplication');
const { cleanupAuditTemp } = require('./scripts/cleanupAuditTemp');
const systemConfig = require('./src/core/models/systemConfig');
const { getSystemDate, getSystemNowParts } = require('./src/utils/dateTime');
const { buildDueAt } = require('./src/modules/scoring/services/scoringTaskService');

const POLL_MS = 60 * 1000;
let running = false;
let timer = null;
let publicationWarmup = null;
let projectionTimer;
let projectionWork;
let lastMaintenanceDay = '';

async function enqueueScheduledScoringEvents() {
  const activities = await messageDataModel.listCurrentScoringActivities();
  const config = await systemConfig.get();
  const now = Date.now();
  for (const activity of activities) {
    const activityId = String(activity.id);
    const orgId = String(activity.org_id);
    await outboxModel.enqueue({
      orgId,
      eventType: 'score_activity_started',
      eventKey: 'score-start:' + activityId,
      payload: {
        type: 'score_activity_started', title: copy.scoreActivityStartedTitle,
        description: copy.scoreActivityStartedDescription, category: 'scoring',
        targetType: 'score_activity', targetId: activityId, targetUrl: '/subpackages/workspace/pages/home/home?subApp=scoring',
        activity
      }
    });
    const dueAt = buildDueAt(activity.end_date, config.timezone);
    if (dueAt && dueAt.getTime() > now && dueAt.getTime() - now <= 24 * 60 * 60 * 1000) {
      await outboxModel.enqueue({
        orgId,
        eventType: 'score_deadline_24h',
        eventKey: 'score-deadline-24h:' + activityId,
        payload: {
          type: 'score_deadline_24h', title: copy.scoreDeadlineTitle,
          description: copy.scoreDeadlineDescription, category: 'scoring',
        targetType: 'score_activity', targetId: activityId, targetUrl: '/subpackages/workspace/pages/home/home?subApp=scoring',
          activity
        }
      });
    }
  }
}

async function tick() {
  if (running) return;
  running = true;
  try {
    try { await require('./src/core/models/calendarReminders').tick(); }
    catch(error) { console.error('[calendar-reminders]',error.code || error.name); }
    await enqueueScheduledScoringEvents();
    await outboxService.processBatch(50);
    const now = new Date();
    const config = await systemConfig.get();
    const maintenanceDay = getSystemDate(now, config.timezone);
    const clock = getSystemNowParts(now, config.timezone);
    if (clock.hour === 3 && clock.minute < 5 && lastMaintenanceDay !== maintenanceDay) {
      await notificationModel.cleanupOld(30);
      await outboxModel.cleanupDone(30);
      await outboxModel.cleanupDead(90);
      await requestDeduplication.cleanupOld(pool, { retentionDays: 90, batchSize: 500, maxBatches: 20 });
      await cleanupAuditTemp({ maxAgeMs: 24 * 60 * 60 * 1000 });
      for (let batch = 0; batch < 20; batch += 1) {
        if (await require('./src/core/models/hrImportV2').cleanup() < 200) break;
      }
      lastMaintenanceDay = maintenanceDay;
    }
  } catch (error) {
    console.error('[notification-worker] tick failed:', error);
  } finally {
    running = false;
  }
}

async function start() {
  await pool.query('SELECT 1');
  await verifySchemaContract(pool);
  // 部署重载不额外处理业务，继续按原周期轮询。
  timer = setInterval(() => {
    tick();
    warmScoringPublication();
  }, POLL_MS);
  projectionTimer = setInterval(() => {
    projectionWork = require('./src/modules/scoring/services/scoreProjection').tick();
  }, 2000);
  console.log('[notification-worker] started');
}

function warmScoringPublication() {
  if (publicationWarmup) return;
  publicationWarmup = require('./src/modules/scoring/services/publicationSummary').warmNextPublishedActivity()
    .catch(error => console.error('[scoring-publication]', error.code || error.name))
    .finally(() => { publicationWarmup = null; });
}

async function shutdown() {
  if (timer) clearInterval(timer);
  if (projectionTimer) clearInterval(projectionTimer);
  await projectionWork;
  while (running) await new Promise((resolve) => setTimeout(resolve, 100));
  await publicationWarmup;
  await pool.end();
  process.exit(0);
}

process.on('SIGTERM', shutdown);
process.on('SIGINT', shutdown);
start().catch((error) => {
  console.error('[notification-worker] start failed:', error);
  process.exit(1);
});
