'use strict';

const assert = require('node:assert/strict');
const path = require('node:path');
const test = require('node:test');

const root = path.resolve(__dirname, 'fixture');
require.cache[require.resolve('../src/config/db')] = { loaded: true, exports: {} };
require.cache[require.resolve('../src/utils/logger')] = { loaded: true, exports: { logger: {} } };
require.cache[require.resolve('../src/modules/audit/utils/fileSecurity')] = { loaded: true, exports: { UPLOAD_DIR: root } };
const upload = require('../src/core/models/auditTempUpload');
const storage = require('../src/modules/audit/services/auditFileStorageMaintenance');
const commit = require('../src/modules/audit/services/auditFileCommitCoordinator');

test('附件维护和文件提交继续从原有入口判断附件路径', () => {
  assert.equal(storage.isInsideRoot, commit.isInsideRoot);
  for (const folder of ['_tmp', 'submission-1']) {
    assert.equal(storage.isInsideRoot(root, path.join(root, folder, 'file.pdf')), true);
  }
});

test('临时附件配额与维护周期保留各自的单位、上下限和默认值', () => {
  assert.deepEqual(upload.loadLimits({}), upload.DEFAULT_LIMITS);
  assert.deepEqual(upload.loadLimits({
    AUDIT_TEMP_ACCOUNT_MAX_FILES: '1',
    AUDIT_TEMP_ACCOUNT_MAX_BYTES: '1024',
    AUDIT_TEMP_GLOBAL_MAX_FILES: '100000',
    AUDIT_TEMP_GLOBAL_MAX_BYTES: String(1024 ** 4),
    AUDIT_TEMP_LOCK_TIMEOUT_SECONDS: '10'
  }), { accountFiles: 1, accountBytes: 1024, globalFiles: 100000, globalBytes: 1024 ** 4, lockTimeoutSeconds: 10 });
  const hour = 3600000;
  for (const [grace, interval] of [[hour, 60000], [30 * 24 * hour, 24 * hour]]) {
    const job = storage.createAuditFileStorageMaintenance({ orphanGraceMs: String(grace), intervalMs: interval });
    assert.equal(job.orphanGraceMs, grace);
    assert.equal(job.intervalMs, interval);
  }
  const defaults = storage.createAuditFileStorageMaintenance({ orphanGraceMs: '1', intervalMs: '86400001' });
  assert.equal(defaults.orphanGraceMs, storage.DEFAULT_ORPHAN_GRACE_MS);
  assert.equal(defaults.intervalMs, storage.DEFAULT_MAINTENANCE_INTERVAL_MS);
  assert.equal(upload.loadLimits({ AUDIT_TEMP_ACCOUNT_MAX_FILES: '25.9' }).accountFiles, 25);
});
