const assert = require('assert');
const fs = require('fs');
const path = require('path');

const root = path.resolve(__dirname, '..');
const messageDataSource = fs.readFileSync(
  path.join(root, 'src/modules/audit/models/messageData.js'),
  'utf8'
);
const workerSource = fs.readFileSync(path.join(root, 'notificationWorker.js'), 'utf8');
const notificationCopy = require('../src/locales/zh-CN/notificationWorker');
const backupSource = fs.readFileSync(path.join(root, 'backup.js'), 'utf8');
const outboxServiceSource = fs.readFileSync(
  path.join(root, 'src/modules/audit/services/notificationOutboxService.js'),
  'utf8'
);
const outboxModelSource = fs.readFileSync(
  path.join(root, 'src/modules/audit/models/notificationOutbox.js'),
  'utf8'
);
const migrationSource = fs.readFileSync(
  path.join(root, 'db/deploy/20260728143000_shared_audit_uploads.sql'),
  'utf8'
);

assert.match(messageDataSource, /SELECT h\.id, h\.name/);
assert.doesNotMatch(messageDataSource, /SELECT ui\.hr_id, h\.name/);
assert.match(outboxServiceSource, /buildRecipient\(job, 'user', user\.id/);
assert.doesNotMatch(outboxServiceSource, /buildRecipient\(job, 'user', user\.hr_id/);
assert.match(outboxServiceSource, /notificationModel\.batchCreate\(items\)/);
assert.match(outboxServiceSource, /null, actor, target => permission\.allowed\(targetResource\(target, job\.org_id\)\)/);
assert.match(workerSource, /copy\.scoreActivityStartedTitle/);
assert.match(workerSource, /copy\.scoreDeadlineTitle/);
assert.match(workerSource, /buildDueAt\(activity\.end_date, config\.timezone\)/);
assert.doesNotMatch(workerSource, /endOfShanghaiDay|getFullYear\(|getHours\(/);
assert.doesNotMatch(messageDataSource, /CURDATE\(\)/);
assert.ok(notificationCopy.scoreActivityStartedTitle);
assert.ok(notificationCopy.scoreDeadlineTitle);
assert.match(workerSource, /cleanupDead\(90\)/);
assert.match(workerSource, /cleanupOld\(pool, \{ retentionDays: 90/);
assert.match(workerSource, /await cleanupAuditTemp/);
assert.strictEqual(workerSource.trimStart().startsWith('process.umask(0o077);'), true);
assert.match(outboxModelSource, /status = 'processing'[\s\S]*attempts >= 8[\s\S]*INTERVAL 10 MINUTE/);
assert.match(backupSource, /pipeline\(mysqldump\.stdout, gzip, outStream\)/);
assert.match(backupSource, /'--protocol=TCP'/);
assert.match(backupSource, /\.uploads\.tar\.gz/);
assert.match(backupSource, /fs\.renameSync\(temporaryFile, outFile\)/);
assert.match(migrationSource, /status = 'dead'/);
assert.match(migrationSource, /idx_notification_recipient_page/);

const adminScript = require('../scripts/notificationOutboxAdmin');
assert.deepStrictEqual(adminScript.parseArgs(['node', 'script', 'status']), {
  command: 'status',
  id: ''
});
assert.deepStrictEqual(adminScript.parseArgs(['node', 'script', 'retry', '--id', 'job-1']), {
  command: 'retry',
  id: 'job-1'
});
assert.throws(
  () => adminScript.parseArgs(['node', 'script', 'retry', '--id', '../bad']),
  /合法/
);

console.log('通知投递、死信、维护与备份可靠性测试通过');
