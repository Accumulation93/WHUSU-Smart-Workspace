'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { render } = require('../scripts/renderOperationLogPolicy');
const routes = require('../src/config/operationRoutes.json');
const { isRestricted } = require('../src/utils/operationContext');

test('敏感路径与服务端同源，含尾斜杠和内部 503，网关只记录时间、状态和追踪号', () => {
  const { http, server } = render();
  const set = new Set(Array.from(http.matchAll(/^ +([^ ]+) 1;$/gm), match => match[1].toLowerCase()));
  for (const name of Object.keys(routes)) {
    for (const suffix of ['', '/']) assert.equal(set.has(name.toLowerCase() + suffix), isRestricted(name), name);
  }
  assert.ok(set.has('/custom_503.json'));
  assert.ok(set.has('/api/auth/password/session'));
  assert.ok(!set.has('/api/submitscorerecord'));
  assert.equal(http.split('\n').at(-1), "log_format whusu_private '$time_iso8601 $status $whusu_trace';");
  assert.match(http, /default \$request_id;/);
  assert.match(http, /map \$whusu_private \$whusu_public { default 0; 0 1; }/);
  assert.match(server, /combined if=\$whusu_public;/);
  assert.match(server, /whusu_private if=\$whusu_private;/);
});

test('按天轮换的文件仅限本项目六个输出，不清空正在写入的文件', () => {
  const policy = fs.readFileSync(path.join(__dirname, '../scripts/whusu-pm2.logrotate'), 'utf8');
  const files = policy.split(' {')[0].split(' ').sort();
  const config = fs.readFileSync(path.join(__dirname, '../ecosystem.config.js'), 'utf8');
  const actual = Array.from(config.matchAll(/(?:error|out)_file:\s*'([^']+)'/g), match => match[1]).sort();
  assert.equal(actual.length, 6);
  assert.deepEqual(files, actual);
  assert.match(policy, /daily\s+rotate 14/);
  assert.match(policy, /pm2 reloadLogs/);
  assert.doesNotMatch(policy, /copytruncate|\*|restart/);
});
