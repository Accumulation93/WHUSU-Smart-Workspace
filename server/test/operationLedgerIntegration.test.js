'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { randomUUID, randomBytes } = require('node:crypto');
const { spawnSync } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');
const ledgerDatabase = require('./helpers/operationLedgerDatabase');
const { toMysqlUtc } = require('../src/utils/dateTime');
const { createLogRetention } = require('../src/utils/logRetention');

test('本机隔离库验证流水追加、查询、校验和保留期限', async t => {
  const { db } = await ledgerDatabase(t);
  for (const file of ['20261230173500_scoring_audit_history.sql', '20261230173600_operation_ledger.sql']) {
    const ddl = fs.readFileSync(path.join(__dirname, '../db/deploy', file), 'utf8');
    await db.query(ddl);
    await db.query(ddl);
  }
  const ledger = require('../src/core/models/operationLedger');
  const scoreHistory = require('../src/modules/scoring/models/scoreAuditHistory');
  const now = Date.now();
  const event = (kind = 'api', orgId = 'test') => ({
    traceId: randomUUID(), at: now, kind, operation: '/api/summary', orgId,
    httpStatus: 200, status: 'success', accountId: 'ac1', personId: 'p1', contextId: 'c1',
    assignmentId: 'a1', role: 'user', detail: { values: [{ short: 2.5, a: true }, '文字', null], passed: true }
  });
  function cli(args, expectedExit = 0) {
    const result = spawnSync(process.execPath, [path.resolve(__dirname, '../scripts/readOperationLedger.js'), ...args],
      { cwd: require('node:os').tmpdir(), windowsHide: true, encoding: 'utf8' });
    assert.equal(result.status, expectedExit, result.stderr);
    return JSON.parse(result.stdout);
  }
  const first = event();
  await t.test('同请求不同类别独立追加，重复写入保留首次内容，批量、组织、时间及游标正确', async () => {
    const otherKind = { ...first, kind: 'ui' };
    const batch = [first, otherKind, ...Array.from({ length: 53 }, () => event()), event('api', 'another')];
    await Promise.all([ledger.insertBatch(batch), ledger.insertBatch([{ ...first }])]);
    await ledger.insertBatch([{ ...first, status: 'later' }]);
    const byTrace = await ledger.listForOrg('test', { traceId: first.traceId, accountId: 'ac1', personId: 'p1' });
    assert.equal(byTrace.events.length, 2);
    assert.deepEqual(byTrace.events.find(item => item.kind === 'api'), { ...first, verified: true });
    assert.deepEqual(byTrace.events.find(item => item.kind === 'ui'), { ...otherKind, verified: true });
    const page = await ledger.listForOrg('test', { from: now, to: now + 1 });
    assert.equal(page.events.length, 50);
    assert.equal((await ledger.listForOrg('test', { to: now })).events.length, 0);
    await ledger.insertBatch([event()]);
    const second = await ledger.listForOrg('test', { cursor: page.nextCursor });
    assert.equal(second.events.length, 5);
    assert.equal(second.nextCursor, null);
    assert.equal(new Set([...page.events, ...second.events].map(row => row.traceId + row.kind)).size, 55);
    assert.equal((await ledger.listForOrg('another')).events.length, 1);
    assert.equal((await ledger.listForOrg('Test')).events.length, 0);
    assert.equal((await ledger.listForOrg('test', { kind: 'ui' })).events.length, 1);
  });
  await t.test('匿名只查指定跟踪号，有身份但无组织时不作为匿名记录', async () => {
    const anon = { ...event('api', ''), accountId: '', personId: '', contextId: '', assignmentId: '', role: '' };
    const identified = event('api', '');
    await ledger.insertBatch([anon, identified]);
    assert.deepEqual(cli(['--anonymous', '--trace', anon.traceId]).events, [{ ...anon, verified: true }]);
    assert.equal((await ledger.listAnonymousByTrace(identified.traceId)).events.length, 0);
    assert.equal((await ledger.listAnonymousByTrace(first.traceId)).events.length, 0);
  });
  await t.test('密钥轮换可验证旧事件，变动后不展示未核实的详情', async () => {
    process.env.AUTH_IDENTITY_LEGACY_SECRET = process.env.AUTH_IDENTITY_SECRET;
    process.env.AUTH_IDENTITY_SECRET = randomBytes(48).toString('hex');
    const args = ['--org', 'test', '--kind', 'ui', '--trace', first.traceId];
    assert.equal(cli(args).events[0].verified, true);
    const [[row]] = await db.query("SELECT * FROM operation_ledger WHERE kind='ui'");
    assert.equal(ledger.verify(row), true);
    for (const key of ['org_id', 'person_id', 'status', 'role', 'operation', 'detail']) {
      assert.equal(ledger.verify({ ...row, [key]: 'changed' }), false);
    }
    await db.query("UPDATE operation_ledger SET detail=JSON_OBJECT('changed',true) WHERE kind='ui'");
    assert.deepEqual(cli(args, 2).events, [{ verified: false }]);
  });
  await t.test('评分历史独立按组织验证，保留实际答案，禁止跨组织返回', async () => {
    const entry = { org_id: 'test', activity_id: 'activity', record_id: 'record', score_kind: 'subjective',
      target_id: 'target', before_answers: [[1, 5, false], [2, null, true]], before_score: 5 };
    await scoreHistory.reject(db, entry, 'invalid_params');
    await scoreHistory.reject(db, { ...entry, org_id: 'Test' }, 'invalid_params');
    const page = cli(['--org', 'test', '--scoring', '--activity', 'activity', '--record', 'record']);
    assert.equal(page.events.length, 1);
    assert.equal(page.events[0].verified, true);
    assert.equal(page.events[0].integrity_hmac, undefined);
    assert.deepEqual(page.events[0].before_answers, entry.before_answers);
    await db.query('UPDATE scoring_audit_history SET before_score=4 WHERE id=?', [page.events[0].id]);
    assert.deepEqual((await ledger.listScoringForOrg('test')).events, [{ verified: false }]);
  });
  await t.test('UTC 期限内仍能读取，超期先不可读，再分批清理三类和独立评分记录', async () => {
    const day = 86400000;
    const rows = [];
    for (const [kind, days] of [['api', 7], ['critical', 90], ['ui', 7]]) {
      rows.push({ ...event(kind, 'expires'), at: now - days * day - 1 });
      rows.push({ ...event(kind, 'expires'), at: now - days * day });
    }
    await ledger.insertBatch(rows);
    await db.query("UPDATE scoring_audit_history SET created_at=? WHERE CAST(org_id AS BINARY)='test'",
      [toMysqlUtc(now - 90 * day - 1)]);
    const clock = t.mock.method(Date, 'now', () => now);
    try {
      assert.equal((await ledger.listForOrg('expires')).events.length, 3);
      assert.equal((await ledger.listScoringForOrg('test')).events.length, 0);
      assert.deepEqual(await ledger.pruneExpired(), { api: 1, critical: 1, ui: 1, scoring: 1 });
      assert.deepEqual(await ledger.pruneExpired(), { api: 0, critical: 0, ui: 0, scoring: 0 });
      assert.equal((await ledger.listForOrg('expires')).events.length, 3);
    } finally { clock.mock.restore(); }
  });
  await t.test('磁盘持续紧张时两张独立日志表仍保留完整七天，边界后一毫秒才轮换', async () => {
    const day = 86400000;
    const org = 'retention';
    await scoreHistory.reject(db, {
      org_id: org, activity_id: 'activity', record_id: 'record', score_kind: 'subjective',
      target_id: 'target', before_answers: [[1, 5, false]], before_score: 5
    }, 'invalid_params');
    const [[row]] = await db.query('SELECT created_at FROM scoring_audit_history WHERE org_id=?', [org]);
    const at = row.created_at.getTime();
    await ledger.insertBatch(['ui', 'api', 'critical'].map(kind => ({ ...event(kind, org), at })));
    const days = createLogRetention();
    const low = { application: 20 * 1024 ** 3, database: 20 * 1024 ** 3, backup: 0 };
    const clock = t.mock.method(Date, 'now', () => at + 7 * day);
    try {
      await ledger.pruneExpired(days(low));
      await ledger.pruneExpired(days(low));
      const events = (await ledger.listForOrg(org)).events;
      assert.equal(events.length, 3);
      assert.ok(events.every(item => item.verified));
      assert.equal((await ledger.listScoringForOrg(org)).events[0].verified, true);
      clock.mock.mockImplementation(() => at + 7 * day + 1);
      await ledger.pruneExpired(days({ ...low, database: null }));
      assert.deepEqual((await ledger.listForOrg(org)).events.map(item => item.kind), ['critical']);
      assert.equal((await ledger.listScoringForOrg(org)).events.length, 1);
      await ledger.pruneExpired(days(low));
      assert.equal((await ledger.listScoringForOrg(org)).events.length, 1);
      await ledger.pruneExpired(days(low));
      for (const table of ['operation_ledger', 'scoring_audit_history']) {
        const [remaining] = await db.query('SELECT id FROM ?? WHERE org_id=?', [table, org]);
        assert.equal(remaining.length, 0);
      }
    } finally { clock.mock.restore(); }
  });
  await t.test('旧日志只清理确认无业务依赖的类型，保留合并、旧授权、迁移、场地和删除凭据', async () => {
    const { pruneAuthLogs } = require('../src/core/models/authLogRetention');
    for (const [file, tables] of [
      ['init.sql', ['auth_audit_events', 'admin_permission_audit_logs']],
      ['deploy/20261031160000_unified_authorization.sql', ['authorization_changes', 'authorization_rules']],
      ['deploy/20261101023000_organization_config_copy.sql', ['organization_config_copy_changes']]
    ]) {
      const source = fs.readFileSync(path.join(__dirname, '../db', file), 'utf8');
      for (const table of tables) {
        const start = source.indexOf('CREATE TABLE IF NOT EXISTS ' + table + ' (');
        assert.ok(start >= 0);
        await db.query(source.slice(start, source.indexOf(';', start) + 1));
      }
    }
    const at = Math.floor(Date.now() / 1000) * 1000;
    const day = 86400000;
    const old = toMysqlUtc(at - 91 * day);
    const recent = toMysqlUtc(at - 7 * day);
    const authEvents = ['persons_merged', 'membership_assignment_revoked', 'person_permanently_deleted',
      'global_super_admin_offline_bootstrap', 'venue_booking_cancelled', 'unknown_future_event', 'WECHAT_SESSION_CREATED'];
    await db.query('INSERT INTO auth_audit_events (id, event_type, organization_id, created_at) VALUES ?', [
      [...authEvents.map(name => [name, name, 'a', old]), ['login', 'wechat_session_created', null, old],
        ['login2', 'password_session_created', 'b', old], ['recent', 'auth_context_activated', 'b', recent]]
    ]);
    await db.query(`INSERT INTO authorization_rules (id, org_id, name, policy_json, source_kind)
      VALUES ('manual','a','test','{}','manual'), ('legacy','a','test','{}','legacy_verification')`);
    await db.query('INSERT INTO authorization_changes (id, org_id, actor_context_id, action, target_id, created_at) VALUES ?', [[
      ['manual', 'a', 'user', 'rule_update', 'manual', old], ['legacy', 'a', 'user', 'rule_update', 'legacy', old],
      ['nonlocal', 'b', 'user', 'rule_update', 'manual', old], ['retire', 'a', 'user', 'business_role_retire', 'r', old],
      ['migration', 'a', 'migration:1', 'rule_create', 'r', old], ['published', 'a', 'user', 'scheme_publish', 'r', old],
      ['grant', 'b', 'user', 'verification_grant_migration', 'r', old]
    ]]);
    await db.query(`INSERT INTO admin_permission_audit_logs
      (id, org_id, operator_admin_id, target_admin_id, action, snapshot_json, created_at) VALUES ?`, [[
      ['a', 'a', 'user', 'r', 'partial_update', '{}', old], ['b', 'b', 'user', 'r', 'new_action', '{}', old]
    ]]);
    await db.query(`INSERT INTO organization_config_copy_changes
      (id, org_id, actor_context_id, action, target_id, created_at) VALUES ?`, [[
      ['c', 'b', 'user', 'enable_batch_item', 'r', old], ['d', 'b', 'user', 'share', 'r', recent]
    ]]);
    async function remaining(table) {
      const [results] = await db.query('SELECT id FROM ??', [table]);
      return results.map(row => row.id).sort();
    }
    const clock = t.mock.method(Date, 'now', () => at);
    try {
      assert.equal(await pruneAuthLogs(90), 6);
      assert.equal(await pruneAuthLogs(7), 0);
      assert.deepEqual(await remaining('authorization_changes'), ['grant', 'legacy', 'migration', 'nonlocal', 'retire']);
      assert.deepEqual(await remaining('authorization_rules'), ['legacy', 'manual']);
      assert.deepEqual(await remaining('auth_audit_events'), [...authEvents, 'recent'].sort());
      assert.deepEqual(await remaining('admin_permission_audit_logs'), ['b']);
      assert.deepEqual(await remaining('organization_config_copy_changes'), ['d']);
      clock.mock.mockImplementation(() => at + 1000);
      assert.equal(await pruneAuthLogs(7), 2);
      await db.query('INSERT INTO auth_audit_events (id, event_type, created_at) VALUES ?',
        [Array.from({ length: 253 }, (_, n) => ['entry-' + n, 'auth_context_activated', old])]);
      assert.equal(await pruneAuthLogs(7), 250);
      assert.equal(await pruneAuthLogs(7), 3);
      assert.deepEqual(await remaining('auth_audit_events'), authEvents.sort());
    } finally { clock.mock.restore(); }
  });
});
