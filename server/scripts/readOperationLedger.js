'use strict';

// 仅供有数据库读取权及校验密钥的本机运维使用。无组织事件只能按服务端跟踪号单独核查。
const { parseArgs } = require('node:util');
const { parseAbsoluteTime } = require('../src/utils/dateTime');

const names = {
  trace: 'traceId', kind: 'kind', person: 'personId', account: 'accountId', context: 'contextId',
  assignment: 'assignmentId', operation: 'operation', status: 'status', activity: 'activityId',
  record: 'recordId', target: 'targetId', scorer: 'scorerPersonId', event: 'eventType',
  limit: 'limit', cursor: 'cursor', from: 'from', to: 'to'
};
const usage = [
  'readOperationLedger.js --org ID [--scoring] [--trace ID] [--from ISO_UTC] [--to ISO_UTC] [--limit 1..50] [--cursor CURSOR]',
  '  --person ID --account ID --context ID --assignment ID --operation PATH',
  '  --kind api|critical|ui --status CODE',
  '  --scoring --activity ID --record ID --target ID --scorer ID --event TYPE',
  'readOperationLedger.js --anonymous --trace UUID'
].join('\n');

function options(args) {
  const { values, tokens } = parseArgs({ args, tokens: true, options: {
    ...Object.fromEntries(['org', ...Object.keys(names)].map(name => [name, { type: 'string' }])),
    anonymous: { type: 'boolean' }, scoring: { type: 'boolean' }
  } });
  if (tokens.length !== Object.keys(values).length) throw new Error('duplicate_option');
  if (values.anonymous) {
    if (!values.trace || tokens.length !== 2) throw new Error('trace_required');
    return { anonymous: true, traceId: values.trace };
  }
  if (!values.org?.trim()) throw new Error('organization_required');
  const filters = {};
  for (const [name, field] of Object.entries(names)) {
    const value = values[name];
    if (value === undefined) continue;
    if (!value.trim()) throw new Error('invalid_option');
    if (field === 'from' || field === 'to') {
      if (!/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{1,3})?Z$/.test(value)) throw new Error('utc_required');
      filters[field] = parseAbsoluteTime(value);
      if (filters[field] === null) throw new Error('invalid_time');
    } else if (field === 'limit') {
      if (!/^([1-9]|[1-4]\d|50)$/.test(value)) throw new Error('invalid_limit');
      filters.limit = Number(value);
    } else filters[field] = value;
  }
  if (filters.from >= filters.to) throw new Error('invalid_time_range');
  return { orgId: values.org, scoring: values.scoring === true, filters };
}

async function query(ledger, selection) {
  if (selection.anonymous) return ledger.listAnonymousByTrace(selection.traceId);
  if (selection.scoring) return ledger.listScoringForOrg(selection.orgId, selection.filters);
  return ledger.listForOrg(selection.orgId, selection.filters);
}

async function main(args) {
  if (args.length === 1 && args[0] === '--help') return console.log(usage);
  const selection = options(args);
  require('dotenv').config({ quiet: true });
  require('../src/core/services/identityCrypto').validateIdentityCryptoConfig();
  const pool = require('../src/config/db');
  try {
    const result = await query(require('../src/core/models/operationLedger'), selection);
    console.log(JSON.stringify(result));
    if (result.events.some(event => !event.verified)) process.exitCode = 2;
  } finally {
    await pool.end();
  }
}

if (require.main === module) {
  main(process.argv.slice(2)).catch(() => {
    // 错误中可能含 SQL、业务参数或连接信息。
    console.error('operation_ledger_read_failed\n' + usage);
    process.exitCode = 1;
  });
}

module.exports = { options, query };
