'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const script = fs.readFileSync(path.join(__dirname, '../scripts/deployProduction.sh'), 'utf8').replace(/\r/g, '');
const functions = script.slice(script.indexOf('production_checkout() {'), script.indexOf('rollback() {'));
const bash = process.platform === 'win32' ? 'C:/Program Files/Git/bin/bash.exe' : 'bash';

function run(t, body) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'workspace-release-check-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const result = spawnSync(bash, ['-se'], {
    input: 'set -euo pipefail\n' + functions + '\n' + body,
    cwd: dir, encoding: 'utf8', windowsHide: true,
    env: { ...process.env, GIT_CONFIG_NOSYSTEM: '1', GIT_CONFIG_GLOBAL: '/dev/null',
      GIT_DIR: undefined, GIT_INDEX_FILE: undefined, GIT_WORK_TREE: undefined }
  });
  assert.equal(result.status, 0, String(result.error || result.stderr || result.stdout));
}

test('同步目录、构建阶段、运行目录分别取用必要文件，保留网页产物与开发文档', t => {
  run(t, `
    trap 'echo "failed at $LINENO: $BASH_COMMAND" >&2' ERR
    REPO_DIR="$PWD/repo"
    RELEASES_DIR="$PWD/releases"
    OLD_RELEASE=""
    git init -q "$REPO_DIR"
    cd "$REPO_DIR"
    mkdir -p server/{src,test} web/{src,public,tests} docs miniprogram shared scripts/ci .github/workflows
    printf 'web/dist/\\nweb/node_modules/\\nserver/node_modules/\\nserver/.env\\n' >.gitignore
    mkdir -p server/db/deploy
    touch server/db/init.sql server/db/deploy/20261230000000_sample.sql
    touch server/src/index.js server/package-lock.json server/.env.example server/test/deploymentAutomation.test.js
    touch web/src/app.js web/public/logo.png web/index.html web/package{,-lock}.json web/vite.config.js web/tests/a.js
    touch docs/readme.md miniprogram/app.js shared/rules.js scripts/retain-web-assets.js
    touch .github/workflows/ci.yml scripts/ci/run.js scripts/remote-collab.ps1 project.private.config.json
    git add .
    git -c user.name=Test -c user.email=test@example.invalid commit -qm fixture
    TARGET_SHA="$(git rev-parse HEAD)"
    NEW_RELEASE="$RELEASES_DIR/$TARGET_SHA"
    git worktree add -q --detach "$PWD/../development" "$TARGET_SHA"
    production_checkout "$REPO_DIR" runtime
    test ! -e docs && test ! -e miniprogram && test ! -e web/src || exit 11
    git worktree add -q --detach "$NEW_RELEASE" "$TARGET_SHA"
    cd "$NEW_RELEASE"
    WHUSU_DEPLOY_RECHECK=1 production_checkout "$NEW_RELEASE" build
    test -f server/test/deploymentAutomation.test.js
    test -f .github/workflows/ci.yml
    test -f web/src/app.js
    test -f web/public/logo.png
    test -f scripts/retain-web-assets.js
    test ! -e web/tests
    test ! -e project.private.config.json
    test ! -e miniprogram
    test ! -e docs
    mkdir -p server/node_modules web/node_modules web/dist
    echo ok >web/dist/index.html
    touch server/.env server/uploads server/node_modules/fixture
    finish_web_build
    test ! -e web/src
    test ! -e web/node_modules
    test ! -e server/test
    test ! -e server/.env.example
    test ! -e server/db/init.sql
    test -f server/db/deploy/20261230000000_sample.sql
    test -f server/node_modules/fixture
    test -f server/uploads
    test -f server/.env
    test -f shared/rules.js
    test -f "$REPO_DIR/../development/docs/readme.md"
    test -f "$REPO_DIR/../development/miniprogram/app.js"
    git diff --quiet HEAD
  `);
});

test('读不到授权记录时不清理，运行、回退和授权兼容版本不参与删除', t => {
  run(t, `
    RELEASES_DIR="$PWD/releases"
    STATE_DIR="$PWD/state"
    LOG_DIR="$PWD/logs"
    REPO_DIR="$PWD/repo"
    SHARED_DIR="$PWD/shared"
    RELEASE_KEEP_COUNT=2
    mkdir -p "$RELEASES_DIR" "$STATE_DIR" "$LOG_DIR"
    for i in 1 2 3 4 5 6; do
      sha="$(printf '%040d' "$i")"
      mkdir -p "$RELEASES_DIR/$sha/server"
      touch -t "2026120\${i}1200" "$RELEASES_DIR/$sha"
    done
    TARGET_SHA="$(printf '%040d' 6)"
    NEW_RELEASE="$RELEASES_DIR/$TARGET_SHA"
    OLD_RELEASE="$RELEASES_DIR/$(printf '%040d' 2)"
    printf '%040d\\n' 3 >"$STATE_DIR/server_sha"
    log() { :; }
    node() { return 1; }
    git() { echo called >>calls; }
    prune_releases
    test ! -e calls
    node() { printf '%040d\\n' 4; }
    git() {
      case "$3" in
        rev-parse) basename "$2" ;;
        worktree) basename "$6" >>calls ;;
      esac
    }
    readlink() {
      if [[ "$1" == -f ]]; then echo "$2"; return; fi
      if [[ "$1" == */uploads ]]; then echo "$SHARED_DIR/uploads"; else echo "$SHARED_DIR/server.env"; fi
    }
    prune_releases
    test "$(cat calls)" = "$(printf '%040d' 1)"
  `);
});
