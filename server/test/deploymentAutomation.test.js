const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');

const migrationTools = require('../scripts/runDeploymentMigrations');
const databaseTools = require('../scripts/deploymentDatabase');

function testMigrationDiscoveryAndLedger() {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'whusu-smart-workspace-migrations-'));
  fs.writeFileSync(path.join(directory, '20260717010101_add_table.sql'), 'CREATE TABLE IF NOT EXISTS demo (id INT);\n');
  fs.writeFileSync(path.join(directory, '20260717010202_drop_table.sql'), 'DROP TABLE IF EXISTS legacy_demo;\n');
  fs.writeFileSync(
    path.join(directory, '20260717010303_rewrite_data.sql'),
    '-- @destructive 需要备份的数据修复\nUPDATE demo SET id = id + 1;\n'
  );
  const migrations = migrationTools.discoverMigrations(directory);
  assert.strictEqual(migrations.length, 3);
  assert.strictEqual(migrations[0].destructive, false);
  assert.strictEqual(migrations[1].destructive, true);
  assert.strictEqual(migrations[2].destructive, true);
  const plan = migrationTools.buildPlan(migrations, new Map([[migrations[0].name, migrations[0].checksum]]));
  assert.strictEqual(plan.pendingCount, 2);
  assert.strictEqual(plan.destructive, true);
  assert.throws(
    () => migrationTools.buildPlan(migrations, new Map([[migrations[0].name, '0'.repeat(64)]])),
    /校验和发生变化/
  );
  fs.rmSync(directory, { recursive: true, force: true });
}

function testDatabaseCommandsDoNotExposePassword() {
  const config = { host: '127.0.0.1', port: 3306, user: 'workspace_test', password: 'secret', database: 'whusu_smart_workspace' };
  const dump = databaseTools.dumpArguments(config);
  const restore = databaseTools.mysqlArguments(config);
  assert.ok(dump.includes('--databases'));
  assert.ok(dump.includes('--add-drop-database'));
  assert.ok(dump.includes('--protocol=TCP'));
  assert.ok(restore.includes('--protocol=TCP'));
  assert.ok(!dump.join(' ').includes(config.password));
  assert.ok(!restore.join(' ').includes(config.password));
}

function testDeploymentScriptContract() {
  const script = fs.readFileSync(path.resolve(__dirname, '../scripts/deployProduction.sh'), 'utf8');
  const entrypoint = fs.readFileSync(path.resolve(__dirname, '../scripts/deployEntrypoint.sh'), 'utf8');
  const tmuxSetup = fs.readFileSync(path.resolve(__dirname, '../scripts/setupCollabSession.sh'), 'utf8');
  const ecosystem = fs.readFileSync(path.resolve(__dirname, '../ecosystem.config.js'), 'utf8');
  const remoteCollab = fs.readFileSync(path.resolve(__dirname, '../../scripts/remote-collab.ps1'), 'utf8');
  const workflow = fs.readFileSync(path.resolve(__dirname, '../../.github/workflows/ci.yml'), 'utf8');
  assert.match(script, /flock -n/);
  assert.ok(script.indexOf('flock -n') < script.indexOf('mapfile -t EXISTING_RELEASES'));
  assert.ok(script.indexOf('flock -n') < script.indexOf('remote set-url'));
  assert.match(script, /pull --ff-only/);
  assert.match(script, /git_with_timeout/);
  assert.match(script, /worktree add --detach/);
  assert.match(script, /resolve_rollback_tool_release/);
  assert.match(script, /for candidate in "\$OLD_RELEASE" "\$NEW_RELEASE"/);
  assert.match(script, /node "\$rollback_tool_release\/server\/scripts\/deploymentDatabase\.js" restore/);
  assert.doesNotMatch(script, /migrateAuditUploads\.js/, '代码发布和数据库回退均禁止搬迁附件');
  assert.match(script, /reload_release "\$OLD_RELEASE"/);
  assert.match(script, /reload_release "\$NEW_RELEASE"/);
  assert.match(script, /pm2 startOrReload/);
  assert.match(script, /\/var\/lib\/whusu-smart-workspace-deploy\/maintenance\.flag/);
  assert.match(script, /ln -sfn "\$SHARED_DIR\/server\.env"/);
  assert.match(script, /ln -s "\$SHARED_DIR\/uploads"/);
  assert.match(script, /PDF_SIGNING_KEY_ALLOW_LEGACY_PLAINTEXT=true[\s\S]+migrateAuditSigningKeys\.js" --apply/);
  assert.match(script, /node "\$NEW_RELEASE\/server\/scripts\/migrateAuditSigningKeys\.js"/);
  assert.match(script, /-d "\$SHARED_DIR\/uploads\/audit\/_tmp"/);
  assert.match(script, /pm2 delete whusu-smart-workspace-backup/);
  assert.match(script, /pm2 start "\$process_release\/server\/ecosystem\.config\.js" --only whusu-smart-workspace-backup --update-env/);
  assert.match(script, /stop_process_group whusu-smart-workspace-backup/);
  assert.match(script, /stop_process_group whusu-smart-workspace-api/);
  assert.match(script, /pm2 jlist/);
  assert.doesNotMatch(script, /pm2 stop whusu-smart-workspace-api \|\| true/);

  // 零中断发布契约：非破坏性迁移必须在线执行（不停进程、不进维护状态），上流量前
  // 先在独立端口预检新版本，失败即放弃发布；只有破坏性迁移或 UTC 切换才停机。
  assert.match(script, /ONLINE_DEPLOY=0/);
  assert.match(script, /PLAN_DESTRUCTIVE=/);
  assert.match(script, /\$PENDING_COUNT" -gt 0 && "\$UTC_CUTOVER_REQUIRED" -eq 0 && "\$PLAN_DESTRUCTIVE" -eq 0/);
  assert.match(script, /保持在线发布（不进入维护状态）/);
  assert.match(script, /preflight_new_release "\$\(read_port\)"/);
  const onlineStart = script.indexOf('if [[ "$PENDING_COUNT" -gt 0 && "$UTC_CUTOVER_REQUIRED" -eq 0');
  const onlineRest = onlineStart >= 0 ? script.slice(onlineStart) : '';
  const onlineElse = onlineRest.match(/\r?\n  else\r?\n/);
  assert.ok(onlineStart > 0 && onlineElse, '应存在在线迁移分支');
  const onlineBranch = onlineRest.slice(0, onlineElse.index);
  assert.doesNotMatch(onlineBranch, /stop_process_group/);
  assert.doesNotMatch(onlineBranch, /touch "\$MAINTENANCE_FLAG"/);
  const onlineRollback = script.slice(
    script.indexOf('if [[ "$ONLINE_DEPLOY" -eq 1 ]]; then', script.indexOf('rollback() {')),
    script.indexOf('log "部署在第 ${failed_line} 行失败，开始自动恢复"')
  );
  assert.ok(onlineRollback.length > 0, '在线发布失败必须有独立的回退分支');
  assert.doesNotMatch(onlineRollback, /stop_process_group/);
  assert.doesNotMatch(onlineRollback, /deploymentDatabase\.js" restore/);
  assert.match(onlineRollback, /reload_release "\$OLD_RELEASE"/);
  assert.match(script, /stop_preflight/);
  // 滚动重载必须给足启动时间，否则正常但稍慢的启动会被判失败而中断服务。
  assert.match(ecosystem, /listen_timeout:\s*20000/);
  assert.match(script, /无法确认全部数据库客户端已经停止，拒绝恢复快照或切换旧版本/);
  assert.match(script, /数据库快照恢复失败，保留维护状态并停止回滚/);
  assert.match(script, /旧版本进程重载失败，保留维护状态/);
  assert.match(script, /stop_process_group whusu-smart-workspace-notification-worker \|\| rollback_stop_failed=1/);
  assert.match(script, /trap 'rollback "\$LINENO"' TERM INT HUP/);
  assert.match(script, /materializeUtcTimeReviews\.js" --status/);
  assert.match(script, /backfillScoreCalculationSnapshots\.js" --require-all/);
  assert.match(script, /backfillScoreCalculationSnapshots\.js" --apply --require-all/);
  assert.match(script, /normalizeScoreCalculationSnapshots\.js" --preflight/);
  assert.match(script, /normalizeScoreCalculationSnapshots\.js" --apply/);
  assert.match(script, /normalizeScoreCalculationSnapshots\.js" --verify/);
  assert.doesNotMatch(script, /provisionSigningEvidence\.js/);
  assert.match(script, /preflightSigningEvidence\.js/);
  assert(script.indexOf('preflightSigningEvidence.js') < script.indexOf('PLAN_JSON='), '密钥预检先于迁移和生产切换');
  assert.match(ecosystem, /AUDIT_EVIDENCE_BACKUP_KEYRING_PATH/);
  assert.match(script, /record-id\+raw-value:v1/);
  assert.match(script, /mappedReviewCount !== unresolvedCount/);
  assert.match(script, /WHUSU_SMART_WORKSPACE_DEPLOY_BRANCH:-main/);
  assert.match(script, /install -m 755/);
  assert.doesNotMatch(script, /require\(['"]dotenv['"]\)/);
  assert.doesNotMatch(script, /git reset --hard/);
  assert.match(workflow, /^permissions:\s*\n\s+contents:\s+read/m);
  assert.match(workflow, /persist-credentials:\s+false/);
  assert.doesNotMatch(workflow, /uses:\s+[^\s#]+@v\d+/);
  assert.match(entrypoint, /git -C "\$REPO_DIR" show/);
  assert.match(entrypoint, /timeout --signal=TERM/);
  assert.match(entrypoint, /bash -n/);
  assert.match(entrypoint, /WHUSU_SMART_WORKSPACE_DEPLOY_BRANCH:-main/);
  assert.match(tmuxSetup, /whusu-smart-workspace-collab/);
  assert.match(tmuxSetup, /whusu-smart-workspace-notification-worker/);
  assert.match(ecosystem, /name: 'whusu-smart-workspace-backup'[\s\S]*cwd: serverRoot/);
  assert.match(ecosystem, /name: 'whusu-smart-workspace-api'[\s\S]*DB_POOL_LIMIT: '20'/);
  assert.match(ecosystem, /name: 'whusu-smart-workspace-notification-worker'[\s\S]*DB_POOL_LIMIT: '10'/);
  assert.match(remoteCollab, /Replace\("`r`n", "`n"\)\.Replace\("`r", "`n"\)/);
  assert.match(remoteCollab, /actions\/runs\?branch=main&event=push/);
  assert.doesNotMatch(remoteCollab, /branch=feature%2Faudit/);
  assert.match(workflow, /github\.ref == 'refs\/heads\/main'/);
  assert.doesNotMatch(workflow, /github\.ref == 'refs\/heads\/feature\/audit'/);
  assert.match(workflow, /timeout-minutes: 45/);
  assert.match(workflow, /env WHUSU_SMART_WORKSPACE_DEPLOY_BRANCH=main \/home\/ubuntu\/whusu-smart-workspace-deploy\/bin\/deploy-entrypoint/);
  assert.doesNotMatch(workflow, /kill-after=10s 120s/);

  // 网页静态产物必须与 release 一起构建和切换：产物缺失时失败关闭，不切换 current。
  assert.match(script, /diff --quiet "\$OLD_SHA" "\$TARGET_SHA" -- server web/);
  assert.match(script, /':!web\/tests' ':!web\/playwright.config.js'/);
  assert.match(script, /WHUSU_DEPLOY_RECHECK:-0/);
  assert.match(script, /npm --prefix "\$NEW_RELEASE\/web" ci --no-audit --no-fund/);
  assert.match(script, /npm --prefix "\$NEW_RELEASE\/web" run build/);
  assert.match(script, /-s "\$NEW_RELEASE\/web\/dist\/index\.html"/);
  // 构建脚本以收紧权限运行，静态产物必须显式放开给 Nginx 运行用户读取。
  assert.match(script, /chmod 711 "\$NEW_RELEASE"/);
  assert.match(script, /chmod 755 "\$NEW_RELEASE\/web" "\$NEW_RELEASE\/web\/dist"/);
  assert.match(script, /find "\$NEW_RELEASE\/web\/dist" -type d -exec chmod 755/);
  assert.match(script, /find "\$NEW_RELEASE\/web\/dist" -type f -exec chmod 644/);
  assert(
    script.indexOf('npm --prefix "$NEW_RELEASE/web" run build')
      < script.indexOf('PLAN_JSON="$(node'),
    '网页构建必须在生产切换之前完成'
  );
  assert.match(workflow, /working-directory: web/);
  assert.match(workflow, /npx playwright install --with-deps chromium/);
  assert.match(workflow, /node scripts\/ci\/run.js/);
  const validation = fs.readFileSync(path.resolve(__dirname, '../../scripts/ci/run.js'), 'utf8');
  assert.match(validation, /\['run', 'build'\]/);
  assert.match(validation, /playwright\/test\/cli.js/);
  assert.match(workflow, /needs: release-ready/);
}

function testUtcReviewExecutionBoundary() {
  const script = fs.readFileSync(path.resolve(__dirname, '../scripts/deployProduction.sh'), 'utf8');
  const marker = script.indexOf('log "物化逐记录历史时间待核对账本"');
  const start = script.lastIndexOf('\n  if [[', marker);
  const end = script.indexOf('\n  fi', marker) + '\n  fi'.length;
  assert(start > 0 && end > start);
  const branch = script.slice(start, end);
  const bash = process.platform === 'win32' ? 'C:/Program Files/Git/bin/bash.exe' : 'bash';
  for (const pending of [0, 1]) {
    for (const cutover of [0, 1]) {
      // 执行真实分支，仅替换外部命令；普通建表不得触碰历史账本，真正切换仍执行两项检查。
      const harness = 'set -eu\nlog() { :; }\ntimeout() { printf "%s\\n" "$*"; }\n' + branch;
      const output = execFileSync(bash, ['-c', harness], { encoding: 'utf8',
        env: { ...process.env, PENDING_COUNT: String(pending), UTC_CUTOVER_REQUIRED: String(cutover), NEW_RELEASE: '/test-release' } });
      assert.strictEqual(output.includes('--materialize'), cutover === 1);
      assert.strictEqual(output.includes('--verify'), cutover === 1);
    }
  }
}

function testCodeOnlyRelease() {
  const read = name => fs.readFileSync(path.resolve(__dirname, '..', name), 'utf8').replace(/\r/g, '');
  const src = read('scripts/deployProduction.sh');
  const entrypoint = read('scripts/deployEntrypoint.sh');
  assert.match(entrypoint, /^exec bash "\$TEMP_SCRIPT" "\$TARGET_SHA"$/m);
  assert.doesNotMatch(entrypoint, /--data-maintenance/);
  assert.doesNotMatch(src, /migrateAuditUploads|provisionSigningEvidence/);
  assert.match(src, /prepareScoringPublications\.js" --check/);
  assert.match(src, /WHUSU_PREFLIGHT_ONLY=1 PORT=/);
  assert.match(src, /if \[\[ "\$PENDING_COUNT" -gt 0 \]\]; then require_data_maintenance; fi/);
  const start = src.indexOf('DATA_MAINTENANCE=0');
  const end = src.indexOf('# 锁必须覆盖', start);
  const required = src.indexOf('  require_data_maintenance\n  SNAPSHOT=');
  assert(start > 0 && end > start && required > end);
  assert(required < src.indexOf('MIGRATION_STARTED=1'));
  assert(!/--apply|--materialize\b|MIGRATION_STARTED=1/.test(src.slice(0, required)));
  const bash = process.platform === 'win32' ? 'C:/Program Files/Git/bin/bash.exe' : 'bash';
  const { spawnSync } = require('node:child_process');
  const sha = 'a'.repeat(40);
  const harness = 'set -eu\nTARGET_SHA="$1"\nlog() { :; }\n' + src.slice(start, end)
    + '\nif [[ "$NEEDS_MIGRATION" == 1 ]]; then require_data_maintenance; fi\necho "$DATA_MAINTENANCE"';
  for (const [args, approved, pending, code, expected] of [
    [[], '', '0', 0, '0'], [[], '', '1', 1], [[], sha, '1', 1],
    [['--data-maintenance'], '', '1', 64], [['--data-maintenance'], 'b'.repeat(40), '1', 64],
    [['--data-maintenance'], sha, '1', 0, '1']
  ]) {
    const run = spawnSync(bash, ['-c', harness, 'test', sha, ...args], { encoding: 'utf8',
      env: { ...process.env, WHUSU_APPROVED_DATA_SHA: approved, NEEDS_MIGRATION: pending } });
    assert.equal(run.status, code, run.stderr);
    if (!code) assert.equal(run.stdout.trim(), expected);
  }
  const api = read('src/index.js');
  assert.doesNotMatch(api, /upgradeLegacyWechatBindings\(|\.securePermissions\(/);
  assert.match(api, /WHUSU_PREFLIGHT_ONLY !== '1'\) auditFileStorageMaintenance.start\(\)/);
  const worker = read('notificationWorker.js');
  assert.doesNotMatch(worker.slice(worker.indexOf('async function start()'), worker.indexOf('timer = setInterval')), /tick\(|warmScoringPublication\(/);
}

testCodeOnlyRelease();
testUtcReviewExecutionBoundary();
testMigrationDiscoveryAndLedger();
testDatabaseCommandsDoNotExposePassword();
testDeploymentScriptContract();
console.log('自动部署、迁移账本与数据库快照契约测试通过');
