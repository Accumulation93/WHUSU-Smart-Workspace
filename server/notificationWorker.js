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
const scoring = require('./src/modules/scoring/services/scoreProjection');
const { databaseVolume } = require('./src/core/models/logStorage');
const { DEFAULT_BACKUP_DIR } = require('./src/utils/hourlyBackupBudget');
const { createDiskPressure } = require('./src/utils/logDiskPressure');
const { createLogRetention, MAX_IMPORTANT_DAYS, scheduleLogPruning, pruneApplicationLogs } = require('./src/utils/logRetention');

// 只在后台进程观测容量。采样与业务请求、流水写入和备份轮换相互独立。
let databaseDirectory;
const diskMonitors = {
  application: createDiskPressure({ source: 'application', destination: __dirname }),
  backup: createDiskPressure({ source: 'backup', destination: process.env.BACKUP_DIR || DEFAULT_BACKUP_DIR }),
  database: createDiskPressure({ source: 'database', read: async () => {
    if (!databaseDirectory) databaseDirectory = await databaseVolume(pool, process.env.DB_HOST || 'localhost');
    return require('./src/utils/logDiskBudget').readLogDiskBudget(databaseDirectory);
  } })
};
const retentionDays = createLogRetention();
let lastRetentionDays = MAX_IMPORTANT_DAYS;

async function pruneLogs() {
  await Promise.all(Object.values(diskMonitors).map(monitor => monitor.observe()));
  const days = retentionDays({
    application: diskMonitors.application.availableBytes,
    backup: diskMonitors.backup.availableBytes,
    database: diskMonitors.database.availableBytes
  });
  if (days !== lastRetentionDays) {
    console.log('[operation-ledger] important retention days', days);
    lastRetentionDays = days;
  }
  const results = await Promise.allSettled([
    require('./src/core/models/operationLedger').pruneExpired(days),
    require('./src/core/models/authLogRetention').pruneAuthLogs(days),
    pruneApplicationLogs(days)
  ]);
  const failed = results.find(result => result.status === 'rejected');
  if (failed) throw failed.reason;
}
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

let stopLogPruning;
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
    projectionWork = scoring.tick(true);
  }, POLL_MS);
  projectionTimer = setInterval(() => {
    projectionWork = scoring.tick();
  }, 2000);
  stopLogPruning = scheduleLogPruning(pruneLogs, error => {
    console.error('[operation-ledger] prune failed', error.code || error.name);
  });
  console.log('[notification-worker] started');
}

async function shutdown() {
  if (timer) clearInterval(timer);
  if (projectionTimer) clearInterval(projectionTimer);
  await Promise.all([projectionWork, stopLogPruning?.()]);
  while (running) await new Promise((resolve) => setTimeout(resolve, 100));
  await pool.end();
  process.exit(0);
}

process.on('SIGTERM', shutdown);
process.on('SIGINT', shutdown);
start().catch((error) => {
  console.error('[notification-worker] start failed:', error);
  process.exit(1);
});
