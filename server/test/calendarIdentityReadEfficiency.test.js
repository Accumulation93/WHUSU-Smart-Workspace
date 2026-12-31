'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

const pool = {};
require.cache[require.resolve('../src/config/db')] = { loaded: true, exports: pool };
const calendar = require('../src/core/models/calendar');
const impact = require('../src/core/models/identityNatureImpact');

test('日程参与人编辑和日期换算共用一次时区读取，空日程只读时不查时区', async t => {
  const actor = { organizationId: 'org', personId: 'creator' };
  const input = { sourceKind: 'venue_booking', sourceId: 'booking' };
  const event = { id: 'event', org_id: 'org', source_kind: input.sourceKind, source_id: input.sourceId,
    visibility: 'organization', creator_context_json: actor, targets_json: [{ type: 'self' }], version: 1 };
  const sources = require('../src/core/models/calendarSources');
  t.mock.method(sources, 'assertEditable', async () => {});
  t.mock.method(sources, 'participantReadAccess', async () => ({ canRead: true }));
  t.mock.method(require('../src/core/models/contactDirectory'), 'catalog', async () => ({ people: [], fields: [] }));
  const dates = t.mock.method(sources, 'occurrenceDate', async () => '2026-12-01');

  for (const [exists, edit, timezone] of [[true, true, 0], [true, false, 8], [false, true, 5.5], [false, false, 8]]) {
    let reads = 0;
    pool.withTransaction = callback => callback({
      async query(sql, params) {
        if (sql.includes('FROM calendar_events')) {
          assert.deepEqual(params, ['org', input.sourceKind, input.sourceId]);
          return [exists ? [event] : []];
        }
        if (sql.includes('FROM system_config')) {
          reads++;
          return [[{ timezone }]];
        }
        if (/FROM calendar_(exceptions|exits)/.test(sql)) return [[]];
        assert.fail(sql);
      }
    });
    dates.mock.resetCalls();
    const result = await calendar.getParticipants({ ...input, edit }, actor, async () => ({}));
    assert.equal(result.id, exists ? event.id : null);
    assert.equal(result.timezoneOffset, edit ? timezone * 60 : undefined);
    assert.equal(reads, exists || edit ? 1 : 0);
    assert.equal(dates.mock.callCount(), exists ? 1 : 0);
    if (exists) assert.equal(dates.mock.calls[0].arguments[4], timezone * 60);
  }
});

test('身份调整只检查待审申请最新一轮，不按申请反复扫描全表', async () => {
  const submissions = Array.from({ length: 200 }, (_, i) => ({ id: String(i), status: 'pending' }));
  submissions.push({ id: 'closed', status: 'approved' });
  let keyReads = 0;
  const step = (id, submission, round, status = 'pending') => ({
    id, get submission_id() { keyReads++; return submission; }, round, status, approver_identity_id: 'identity'
  });
  const steps = [
    step('old', '0', 1), step('finished', '0', 2, 'approved'), step('closed', 'closed', 1),
    step('latest', '1', '2'), step('previous', '1', 1), step('legacy', '2', null),
    Object.assign(step('other', '1', 2), { step_conditions_json: '[{"identityIds":["other"]}]' })
  ];
  for (let i = 3; i < 200; i++) steps.push(step('done-' + i, String(i), 1, 'approved'));
  const connection = {
    async query(sql, params) {
      if (sql.includes('FROM membership_assignments')) return [[]];
      if (sql.includes('FROM information_schema.columns')) return [[
        { table_name: 'audit_submissions', column_name: 'org_id' },
        { table_name: 'audit_submission_steps', column_name: 'org_id' }
      ]];
      assert.deepEqual(params, ['org']);
      if (sql.includes('FROM audit_submissions ')) return [submissions];
      if (sql.includes('FROM audit_submission_steps ')) return [steps];
      assert.fail(sql);
    }
  };
  const result = await impact.collect(connection, 'org', 'identity', ['staff']);
  assert.deepEqual(result.records.map(row => row.key), ['audit_submission_steps:latest', 'audit_submission_steps:legacy']);
  assert.deepEqual(result.usages, [{ kind: 'audit_history', count: 2, details: [], hiddenCount: 2 }]);
  assert.ok(keyReads <= steps.length * 2, '读取了 ' + keyReads + ' 次申请编号');
});

test('身份变更预览复用本次事务的规则和活动索引，保留不同条件及记录顺序', async () => {
  let reads = 0;
  const rules = Array.from({ length: 200 }, (_, i) => ({
    get id() { reads++; return 'r' + i; }, activity_id: 'a' + i
  }));
  const activities = rules.map((_,i) => ({ get id() { reads++; return 'a' + i; }, name: 'activity ' + i }));
  const clauses = Array.from({ length: 1000 }, (_, i) => ({
    id: 'c' + i, rule_id: 'r' + (i % 200), target_identity_id: 'identity', nature_ids: '["staff"]'
  }));
  clauses.push({ id:'other', rule_id:'r5', target_identity_id:'identity', nature_ids:'["other"]' });
  const tables = { rate_target_rules:rules, rate_rule_clauses:clauses, score_activities:activities };
  const queries = [];
  const connection = { async query(sql, params) {
    if (sql.includes('FROM membership_assignments')) return [[]];
    if (sql.includes('FROM information_schema.columns')) {
      return [Object.keys(tables).map(table_name => ({ table_name, column_name:'org_id' }))];
    }
    const table = Object.keys(tables).find(name => sql.includes('FROM ' + name + ' '));
    assert.ok(table);
    assert.deepEqual(params, ['org']);
    assert.match(sql, /FOR UPDATE$/);
    queries.push(table);
    return [tables[table]];
  } };
  const result = await impact.collect(connection, 'org', 'identity', ['staff']);
  assert.deepEqual(queries.sort(), Object.keys(tables).sort());
  assert.deepEqual(result.usages, [{ kind:'scoring_rules', count:1000, details:[], hiddenCount:1000 }]);
  assert.deepEqual(result.records.map(row => row.key), clauses.slice(0,1000)
    .map(row => 'rate_rule_clauses:' + row.id).sort((a,b) => a.localeCompare(b)));
  assert.ok(reads <= 2500, '读取上级编号次数 ' + reads);
});
