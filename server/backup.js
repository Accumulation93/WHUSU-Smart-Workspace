'use strict';

// 小时备份保留原有全量 SQL 和审核附件格式，不参与部署快照或数据库恢复。
const { spawn } = require('node:child_process');
const { createHash } = require('node:crypto');
const { createGzip } = require('node:zlib');
const fs = require('node:fs');
const path = require('node:path');
const { compose } = require('node:stream');
const { pipeline } = require('node:stream/promises');
const { createBackupBudget, estimateBytes, DEFAULT_BACKUP_DIR, MIN_RETENTION_HOURS } = require('./src/utils/hourlyBackupBudget');

const INTERVAL_MS = 60 * 60 * 1000;
const BACKUP_NAME = /^whusu_smart_workspace-(\d{4}-\d\d-\d\dT\d\d-\d\d-\d\d)\.(sql|uploads\.tar)\.gz$/;

function log(msg) {
  console.log('[' + new Date().toISOString() + '] ' + msg);
}

function ensureDir(dir) {
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
  fs.chmodSync(dir, 0o700);
}

function secureBackupFile(filePath) {
  fs.chmodSync(filePath, 0o600);
}

function existingBackups(directory) {
  const groups = new Map();
  for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
    const match = entry.isFile() && BACKUP_NAME.exec(entry.name);
    if (!match) continue;
    const file = path.join(directory, entry.name);
    secureBackupFile(file);
    const { size, mtimeMs } = fs.statSync(file);
    const key = match[1];
    if (!groups.has(key)) groups.set(key, { key });
    groups.get(key)[match[2] === 'sql' ? 'sql' : 'uploads'] = { file, size, mtimeMs };
  }
  return [...groups.values()].sort((a, b) => b.key.localeCompare(a.key));
}

function removeFile(file, report) {
  try { fs.unlinkSync(file); } catch (error) {
    if (error.code !== 'ENOENT') report('Backup cleanup failed: ' + path.basename(file) + ' ' + error.code);
  }
}

function cleanOldBackups(groups, cutoff, report) {
  for (const group of groups) {
    const files = [group.sql, group.uploads].filter(Boolean);
    // 硬链接共用附件修改时间，以独立 SQL 的完成时间判断这一组是否过期。
    if ((group.sql || group.uploads).mtimeMs < cutoff) {
      for (const entry of files) removeFile(entry.file, report);
    }
  }
}

async function digest(file, signal) {
  const hash = createHash('sha256');
  for await (const chunk of fs.createReadStream(file, { signal })) hash.update(chunk);
  return hash.digest('hex');
}

// 只复用已完整发布的上一份附件。先固定旧文件，再核对压缩包内容，最后才替换本次临时包。
// 每次都生成独立 SQL，两个归档名均可直接解压。过期轮换只解除目录项，永不原地改写。
async function reuseUploads(groups, temporary, bytes, signal, report) {
  const previous = groups.find(group => group.sql && group.uploads)?.uploads;
  if (!previous || previous.size !== bytes) return;
  const candidate = temporary + '.link';
  let linked = false;
  try {
    await fs.promises.link(previous.file, candidate);
    linked = true;
    const stat = await fs.promises.lstat(candidate);
    if (!stat.isFile() || stat.size !== bytes) return;
    const incoming = await digest(temporary, signal);
    if (incoming !== await digest(candidate, signal)) return;
    await fs.promises.rename(candidate, temporary);
    linked = false;
    report('Identical attachment archive reused: ' + bytes + ' bytes');
  } catch (error) {
    signal?.throwIfAborted();
    report('Attachment reuse skipped, keeping full copy: ' + error.code);
  } finally {
    if (linked) removeFile(candidate, report);
  }
}

async function finishTransfer(child, transfer) {
  let stderr = '';
  child.stderr.on('data', data => {
    if (stderr.length < 16000) stderr += data.toString('utf8');
  });
  const exit = new Promise((resolve, reject) => {
    child.once('error', reject);
    child.once('close', code => {
      if (code === 0) resolve();
      else reject(new Error(stderr.trim() || 'Backup process exited with code ' + code));
    });
  });
  const [streamResult, processResult] = await Promise.allSettled([
    transfer.catch(error => {
      if (child.exitCode === null && !child.killed) child.kill();
      throw error;
    }), exit
  ]);
  if (streamResult.status === 'rejected') throw streamResult.reason;
  if (processResult.status === 'rejected') throw processResult.reason;
}

async function runBackup({ directory, uploadDir, db, retentionHours = 24, report = log,
  readBudget, spawnProcess = spawn, signal, now = Date.now() }) {
  const timestamp = new Date(now).toISOString().replace(/[:.]/g, '-').slice(0, 19);
  const prefix = path.join(directory, 'whusu_smart_workspace-' + timestamp);
  const outFile = prefix + '.sql.gz';
  const temporaryFile = outFile + '.partial';
  const archive = prefix + '.uploads.tar.gz';
  const temporaryArchive = archive + '.partial';
  const hasUploads = fs.existsSync(uploadDir);
  const groups = existingBackups(directory);
  const estimate = estimateBytes(groups, hasUploads);
  const budget = createBackupBudget(directory, report, readBudget);
  report('Starting backup ' + path.basename(outFile) + ', estimated SQL + uploads bytes: '
    + estimate.sql + ' + ' + estimate.uploads);
  await budget.refresh(estimate.sql + estimate.uploads);
  signal?.throwIfAborted();
  if ([outFile, temporaryFile, archive, temporaryArchive].some(file => fs.existsSync(file))) {
    throw new Error('Backup timestamp already in use');
  }

  let archivePublished = false;
  try {
    const mysqldump = spawnProcess('mysqldump', [
      '--protocol=TCP',
      '--host=' + db.host,
      '--port=' + db.port,
      '--user=' + db.user,
      '--single-transaction',
      '--quick',
      '--routines',
      '--triggers',
      '--events',
      '--skip-lock-tables',
      '--no-tablespaces',
      '--set-gtid-purged=OFF',
      db.database
    ], { stdio: ['ignore', 'pipe', 'pipe'], env: { ...process.env, MYSQL_PWD: db.password }, signal });

    const compressor = createGzip();
    const gzip = compose(compressor, budget.guard());
    const outStream = fs.createWriteStream(temporaryFile, { mode: 0o600 });
    await finishTransfer(mysqldump, pipeline(mysqldump.stdout, gzip, outStream));
    if (!compressor.bytesWritten) throw new Error('Empty SQL backup');
    secureBackupFile(temporaryFile);

    if (hasUploads) {
      await budget.refresh(estimate.uploads);
      signal?.throwIfAborted();
      const tar = spawnProcess('tar', [
        '-czf', '-',
        '--exclude=' + path.basename(uploadDir) + '/_tmp',
        '-C', path.dirname(uploadDir), path.basename(uploadDir)
      ], { stdio: ['ignore', 'pipe', 'pipe'], signal });
      const destination = fs.createWriteStream(temporaryArchive, { mode: 0o600 });
      await finishTransfer(tar, pipeline(tar.stdout, budget.guard(), destination));
      if (!destination.bytesWritten) throw new Error('Empty attachment backup');
      secureBackupFile(temporaryArchive);
      await reuseUploads(groups, temporaryArchive, destination.bytesWritten, signal, report);
    }
    await budget.refresh(0);
    signal?.throwIfAborted();
    // SQL 最后发布。附件失败时不留下看似完整的新备份。
    if (hasUploads) {
      fs.renameSync(temporaryArchive, archive);
      archivePublished = true;
    }
    fs.renameSync(temporaryFile, outFile);
  } catch (error) {
    removeFile(temporaryFile, report);
    removeFile(temporaryArchive, report);
    if (archivePublished) removeFile(archive, report);
    throw error;
  }

  if (!hasUploads) {
    report('WARNING: attachment directory missing. SQL-only backup, previous backups retained.');
    return { complete: false, outFile };
  }
  report('Backup complete: ' + path.basename(outFile) + ' and ' + path.basename(archive));
  cleanOldBackups(groups, now - Math.max(MIN_RETENTION_HOURS, retentionHours) * INTERVAL_MS, report);
  return { complete: true, outFile, archive };
}

function start() {
  process.umask(0o077);
  require('dotenv').config({ path: path.join(__dirname, '.env') });
  const directory = process.env.BACKUP_DIR || DEFAULT_BACKUP_DIR;
  const uploadDir = process.env.AUDIT_UPLOAD_DIR || '/home/ubuntu/whusu-smart-workspace-shared/uploads/audit';
  const retentionHours = Number.parseInt(process.env.BACKUP_RETENTION_HOURS || '24', 10);
  const db = {
    host: process.env.DB_HOST || 'localhost',
    port: process.env.DB_PORT || '3306',
    user: process.env.DB_USER,
    password: process.env.DB_PASSWORD,
    database: process.env.DB_NAME || 'whusu_smart_workspace'
  };
  if (!db.user || !db.password) throw new Error('DB_USER and DB_PASSWORD environment variables are required');
  ensureDir(directory);
  const controller = new AbortController();
  const { signal } = controller;
  let timer;
  function shutdown() {
    clearTimeout(timer);
    controller.abort();
  }
  process.once('SIGTERM', shutdown);
  process.once('SIGINT', shutdown);
  async function tick() {
    try { await runBackup({ directory, uploadDir, db, retentionHours, signal }); }
    catch (error) { log('Backup FAILED: ' + error.message); }
    if (!signal.aborted) timer = setTimeout(tick, INTERVAL_MS);
  }
  tick();
}

if (require.main === module) start();

module.exports = { runBackup };
