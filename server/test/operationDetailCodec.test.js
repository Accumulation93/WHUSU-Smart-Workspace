'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const ledgerDatabase = require('./helpers/operationLedgerDatabase');
const { encodeDetail, decodeDetail } = require('../src/utils/operationDetailCodec');
const { randomUUID } = require('node:crypto');
const { pages } = require('../src/config/operationActions.json');
const api = {
  module: 'scoring', kind: 'read', method: 'POST', client: 'wechat', version: '2.1.3',
  requestBytes: 485, responseBytes: 13002, credential: 'header', ms: 43,
  request: { activityId: 'x'.repeat(32), dataType: 'overview' }, result: { overviewRows: 10 }
};
const ui = { source: 'client', events: pages.slice(0, 16).map((page, i) => ({
  eventId: 'mp-example-' + i, at: 1900000000000 + i, page, kind: 'page_show', action: 'enter'
})) };

test('短码始终可读回，不改变历史对象、扩展字段、重复项、短字符串或未知键', () => {
  const collision = JSON.parse('{"__proto__":{"n":2},"constructor":true,"~x":null,"":false,"a":0,"zz":"x","0":"d1"}');
  for (const value of [api, ui, { count: 2 }, {}, { ...api, ...collision, action: '1', kind: '~', source: '~0',
    changes: [collision, collision, null, 0, false, 1.234], request: { page: 3, client: 'a', method: '' } },
  { ...ui, events: [{ ...ui.events[0], extra: 12 }, ...ui.events] }]) {
    const raw = JSON.stringify(value);
    const compact = encodeDetail(value);
    assert.deepEqual(decodeDetail(JSON.parse(raw)), value);
    assert.deepEqual(decodeDetail(JSON.parse(compact)), value);
    assert.ok(Buffer.byteLength(compact) <= Buffer.byteLength(raw));
    assert.equal(JSON.stringify(value), raw);
  }
  assert.deepEqual(decodeDetail(['d1', { 0: 'k', 1: '8', 2: '0' }]), { module: 'scoring', kind: 'read', method: 'POST' });
  assert.throws(() => decodeDetail(['v999', {}]), {
    name: 'TypeError', code: 'unknown_operation_detail_version', message: ''
  });
});

test('MySQL 保存短码与旧行共存，校验原始内容，读取时才展开，篡改不会显示', async t => {
  const { db } = await ledgerDatabase(t);
  await db.query(require('node:fs').readFileSync(require('node:path').join(__dirname,
    '../db/deploy/20261230173600_operation_ledger.sql'), 'utf8'));
  const ledger = require('../src/core/models/operationLedger');
  for (const detail of [api, ui, { count: 2 }]) {
    const traceId = randomUUID();
    await ledger.insertBatch([{ detail, traceId, kind: detail === ui ? 'ui' : 'api', at: Date.now(),
      operation: '/api/summary', orgId: 'sample', httpStatus: 200, status: 'success' }]);
    const [[raw]] = await db.query('SELECT *, JSON_STORAGE_SIZE(detail) AS actual, JSON_STORAGE_SIZE(CAST(? AS JSON)) AS original FROM operation_ledger WHERE trace_id=UUID_TO_BIN(?)', [JSON.stringify(detail), traceId]);
    const read = async () => (await ledger.listForOrg('sample', { traceId })).events[0];
    assert.equal(ledger.verify(raw), true);
    assert.deepEqual((await read()).detail, detail);
    if (detail === api || detail === ui) {
      assert.equal(raw.detail[0], detail === api ? 'd1' : 'u1');
      t.diagnostic(raw.detail[0] + ' ' + raw.original + ' -> ' + raw.actual);
      assert.ok(raw.actual < raw.original);
      await db.query('UPDATE operation_ledger SET detail=? WHERE trace_id=UUID_TO_BIN(?)', [JSON.stringify(detail), traceId]);
      assert.deepEqual(await read(), { verified: false });
    } else assert.deepEqual(raw.detail, detail);
  }
});
