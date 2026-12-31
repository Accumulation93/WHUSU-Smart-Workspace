'use strict';

const routes = require('../src/config/operationRoutes.json');
const { isRestricted } = require('../src/utils/operationContext');

// 只生成配置，不写服务器。沿用站点原有普通日志，内部改写的 503 也按敏感请求处理。
function render() {
  const names = Object.keys(routes).filter(isRestricted).sort();
  if (!names.length || names.some(name => !/^\/api\/[a-zA-Z0-9_/-]+$/.test(name))) {
    throw new Error('invalid_restricted_operation');
  }
  const paths = names.flatMap(name => ['    ' + name + ' 1;', '    ' + name + '/ 1;']);
  return {
    http: [
      'map_hash_bucket_size 128;',
      'map $uri $whusu_private {',
      '    default 0;',
      '    /custom_503.json 1;',
      ...paths,
      '}',
      'map $whusu_private $whusu_public { default 0; 0 1; }',
      'map $upstream_http_x_trace_id $whusu_trace {',
      '    default $request_id;',
      '    "~^[0-9a-fA-F-]{36}$" $upstream_http_x_trace_id;',
      '}',
      "log_format whusu_private '$time_iso8601 $status $whusu_trace';"
    ].join('\n'),
    server: [
      '    access_log /var/log/nginx/access.log combined if=$whusu_public;',
      '    access_log /var/log/nginx/access.log whusu_private if=$whusu_private;'
    ].join('\n')
  };
}

if (require.main === module) console.log(JSON.stringify(render()));
module.exports = { render };
