'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const fs = require('node:fs');
const { validateVolumes, requirements, checkLogCapacity, requiresLogCapacity } = require('../scripts/preflightLogCapacity');
const { createDiskPressure } = require('../src/utils/logDiskPressure');
const { RESERVE } = require('../src/utils/hourlyBackupBudget');

const GiB = 1024 ** 3;
const paths = Object.fromEntries(['application', 'database', 'backup'].map(k => [k, path.resolve(k)]));
const stats = dev => ({ dev, isDirectory: () => true });
const reading = availableBytes => ({ status: 'ok', availableBytes });
// 7 天日常记录、90 天重要记录和 25% 波动共计 57 组样本。
const required = 30031872 * 57 + 6348792 * 57 * 26 + 4.5 * GiB;

test('数据库、服务和备份同盘时，合计增量并只预留一次 3 GiB，按最低读数判断', async () => {
  const opts = { stat: () => stats(0), read: () => reading(required) };
  const groups = await validateVolumes(paths, 24, opts);
  assert.deepEqual(groups, [{ volumes: ['database', 'backup', 'application'], required, free: required }]);
  opts.read = dir => reading(dir === paths.backup ? required - 1 : required);
  await assert.rejects(validateVolumes(paths, 24, opts), /log_capacity_insufficient/);
  opts.read = () => reading(13551009792);
  await assert.rejects(validateVolumes(paths, 24, opts), /log_capacity_insufficient/);
});

test('分盘需要分别留足空间，不能用另一块盘的余量抵扣', async () => {
  const { database, backup, application } = requirements(24);
  const opts = {
    stat: dir => stats(dir === paths.backup ? 2 : 1),
    read: dir => reading(RESERVE + (dir === paths.backup ? backup : database + application))
  };
  assert.equal((await validateVolumes(paths, 24, opts)).length, 2);
  opts.read = dir => reading(dir === paths.backup ? RESERVE + backup - 1 : 100 * GiB);
  await assert.rejects(validateVolumes(paths, 24, opts), /log_capacity_insufficient/);
});

test('备份按程序实际保留的至少 24 小时计算，加算边界备份和正在生成的一份', () => {
  assert.deepEqual(requirements(1), requirements(24));
  assert.equal(requirements(48).backup, 6348792 * 57 * 50);
  for (const hours of [0, -1, 0.5, NaN, Number.MAX_SAFE_INTEGER]) {
    assert.throws(() => requirements(hours), /retention_unknown/);
  }
});

test('不能确认数据库位置、目录或磁盘余量时阻止日志上线', async () => {
  const opts = { stat: () => stats(1), read: () => ({ status: 'unknown' }) };
  await assert.rejects(validateVolumes(paths, 24, opts), /free_space_unknown/);
  await assert.rejects(validateVolumes({ ...paths, database: './relative' }, 24, opts), /path_unknown/);
  opts.stat = () => stats(null);
  await assert.rejects(validateVolumes(paths, 24, opts), /volume_unknown/);
  opts.stat = () => ({ dev: 1, isDirectory: () => false });
  await assert.rejects(validateVolumes(paths, 24, opts), /volume_unknown/);
  await assert.rejects(checkLogCapacity(null, { DB_HOST: 'remote' }), /remote_database_unverified/);
  const db = { query: async () => [[{ directory: paths.database }]] };
  await assert.rejects(checkLogCapacity(db, { DB_HOST: '127.0.0.1', BACKUP_RETENTION_HOURS: '24x' }), /retention_unknown/);
});

test('仅日志迁移和首次后端切换检查容量，独立网页与已运行版本不重复预留', () => {
  for (const name of ['20261230173500_scoring_audit_history.sql', '20261230173600_operation_ledger.sql']) {
    assert.equal(requiresLogCapacity([{ name }]), true);
  }
  assert.equal(requiresLogCapacity([]), false);
  assert.equal(requiresLogCapacity([{ name: '20260101010101_other.sql' }]), false);
  const sh = fs.readFileSync(path.join(__dirname, '../scripts/deployProduction.sh'), 'utf8');
  const positions = [...sh.matchAll(/^check_first_log_release_space\s*$/gm)].map(m => m.index);
  assert.equal(positions.length, 2);
  assert.ok(sh.indexOf('仅切换网页静态产物') < positions[0]);
  assert.ok(positions[0] < sh.indexOf('20260825234500_score_calculation_context_snapshot.sql'));
  assert.ok(positions[1] > sh.indexOf('if ! preflight_new_release'));
  assert.ok(positions[1] < sh.indexOf('原子切换服务版本'));
  assert.match(sh, /WHUSU_RETIRE_CURRENT_SHA[^}]*\[0-9a-f\].*operationLedger\.js[^}]*return 0[^}]*preflightLogCapacity\.js/s);
});

test('后台只发状态变化和间隔提醒，观测异常不影响业务，恢复时保留半 GiB 缓冲', async () => {
  let ms = 0;
  let bytes = 6;
  let calls = 0;
  const events = [];
  const monitor = createDiskPressure({
    source: 'database', now: () => ms, report: e => events.push(e),
    read: async () => {
      calls++;
      if (bytes === null) throw new Error('unavailable');
      return reading(bytes * GiB);
    }
  });
  await Promise.all([monitor.observe(), monitor.observe()]);
  assert.equal(calls, 1);
  for (bytes of [3.75, 2, 3.25, 3.5, 4, 4.5, null, null, 6]) {
    ms += 10001;
    await monitor.observe();
  }
  assert.deepEqual(events.map(e => e.state), ['low', 'critical', 'low', 'normal', 'unknown', 'normal']);
  assert.equal(events[4].availableBytes, null);
});
