'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');
const pool = {};
require.cache[require.resolve('../src/config/db')] = { loaded: true, exports: pool };
const calendar = require('../src/core/models/calendar');
const occurrences = require('../src/core/services/calendarOccurrences');
const actor = { organizationId: 'org', personId: 'p0' };
const window = { from: '2024-01-01T00:00:00Z', to: '2024-02-01T00:00:00Z' };
const day = '2024-01-05';
const members = Array.from({ length: 1000 }, (_, i) => ({ personId: 'p' + i, membershipId: 'm' + i, name: 'Current ' + i }));
const jobs = Array.from({ length: 1100 }, (_, i) => ({ id: 'a' + i, membershipId: 'm' + (i % members.length) }));

function event(id, status = 'active', date = day) {
  return { id, org_id: 'org', creator_person_id: actor.personId, creator_context_json: actor, status,
    visibility: 'private', source_kind: 'manual', version: 1, targets_json: [],
    spec_json: occurrences.normalizeSpec({ title: id, startDate: date, endDate: date, startTime: '09:00', endTime: '10:00',
      recurrence: { frequency: 'none' } }, 0) };
}

function recorded(id, personId, date = day) {
  const start = date + 'T09:00:00.000Z', end = date + 'T10:00:00.000Z';
  return { event_id: id, occurrence_date: date, starts_at: new Date(start), ends_at: new Date(end),
    spec_json: JSON.stringify({ title: 'Saved ' + id, occurrenceDate: date, startAt: start, endAt: end }),
    participants_json: JSON.stringify([{ personId, name: 'Then', assignments: [] }]) };
}
const unrelated = Array.from({ length: 2400 }, (_, i) => recorded('other' + i, members[1 + i % 999].personId));

async function list(events, history, input = window) {
  const reads = { queries: 0, members: 0, jobs: 0, history: 0 };
  const db = { async query(sql, params) {
    reads.queries++;
    if (sql.includes('FROM system_config')) return [[{ timezone: 0 }]];
    assert.equal(params[0], actor.organizationId);
    if (sql.includes('FROM calendar_events')) {
      assert.equal(params[1], actor.personId);
      return [sql.includes("status='active'") ? events.filter(row => row.status === 'active') : events];
    }
    if (sql.includes('FROM calendar_occurrence_records')) {
      const ids = sql.includes('event_id IN (?)') ? new Set(params[1]) : null;
      const [end, start, detail, date] = params.slice(-4);
      assert.match(sql, /\(\(starts_at<\? AND ends_at>\?\) OR \(event_id=\? AND occurrence_date=\?\)\)/);
      const result = history.filter(row => (!ids || ids.has(row.event_id)) &&
        ((row.starts_at < end && row.ends_at > start) || (row.event_id === detail && row.occurrence_date === date)));
      reads.history += result.length;
      return [result];
    }
    if (sql.startsWith('SELECT p.id AS personId')) { reads.members += members.length; return [members]; }
    if (sql.startsWith('SELECT a.id,')) { reads.jobs += jobs.length; return [jobs]; }
    if (sql.includes('FROM identities')) return [[{ id: 'i' }]];
    if (/FROM (calendar_rules|calendar_exceptions|calendar_exits|departments|identity_nature_links|identity_nature_states|assignment_natures|work_groups|org_hr_profile_template_snapshot_fields)/.test(sql)) return [[]];
    assert.fail(sql);
  } };
  pool.withTransaction = operation => operation(db);
  let checks = 0;
  const { items } = await calendar.list(input, actor, async (connection, action) => {
    assert.equal(connection, db);
    assert.equal(action, 'read');
    checks++;
    return {};
  });
  assert.equal(checks, 1);
  return { items, reads };
}

test('日历没有日程或日程全部取消时，只查一次日程，不读整份目录及场次', async () => {
  for (const events of [[], [event('old', 'cancelled')]]) {
    const { items, reads } = await list(events, unrelated);
    assert.deepEqual(items, []);
    assert.deepEqual(reads, { queries: 1, members: 0, jobs: 0, history: 0 });
  }
});

test('月视图只读本次日程对应的历史场次，保留历史标题及同一时刻的顺序', async () => {
  const events = [event('b'), event('a'), event('old', 'cancelled')];
  const { items, reads } = await list(events, [...unrelated, recorded('old', actor.personId), recorded('a', actor.personId)]);
  assert.deepEqual(items.map(item => [item.id, item.title]), [['a', 'Saved a'], ['b', 'b']]);
  assert.equal(reads.history, 1);
});

test('跨月详情保留指定日期的历史场次及当时的参与人', async t => {
  t.mock.method(require('../src/core/services/personReference'), 'personReference', () => 'ref');
  const date = '2023-12-20';
  const { items, reads } = await list([event('past', 'active', date)], [...unrelated, recorded('past', actor.personId, date)],
    { ...window, detailId: 'past', occurrenceDate: date });
  assert.equal(reads.history, 1);
  assert.deepEqual(items.map(item => [item.title, item.occurrenceDate, item.participants[0].name]), [['Saved past', date, 'Then']]);
});
