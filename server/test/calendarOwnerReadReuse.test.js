'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');
const pool = {};
require.cache[require.resolve('../src/config/db')] = { loaded: true, exports: pool };
process.env.AUTH_IDENTITY_SECRET = require('node:crypto').randomBytes(48).toString('hex');
const calendar = require('../src/core/models/calendar');
const reminders = require('../src/core/models/calendarReminders');
const directory = require('../src/core/models/contactDirectory');
const occurrences = require('../src/core/services/calendarOccurrences');
const actor = { organizationId: 'org', personId: 'p599' };
const window = { from: '2032-01-01T00:00:00Z', to: '2032-02-01T00:00:00Z' };

function event(id, owner = actor.personId, date = '2032-01-01') {
  return { id, org_id: 'org', creator_person_id: owner, creator_context_json: { personId: owner },
    visibility: 'private', source_kind: 'manual', status: 'active', version: 1, targets_json: [],
    spec_json: occurrences.normalizeSpec({ title: id, startDate: date, endDate: date,
      startTime: '09:00', endTime: '10:00', reminders: [15], recurrence: { frequency: 'none' } }, 0) };
}

function fixture(t, events) {
  const stats = { reads: 0, catalogs: [], missing: [], receipts: [], exits: [], history: [], saved: [], name: 'Now' };
  const db = { async query(sql, params) {
    if (sql.includes('SELECT creator_person_id')) return [events];
    if (sql.includes('FROM calendar_events')) return [events];
    if (sql.includes('FROM calendar_rules') || sql.includes('FROM calendar_exceptions')) return [[]];
    if (sql.includes('FROM calendar_exits')) return [stats.exits];
    if (sql.includes('FROM calendar_occurrence_records')) return [stats.history];
    if (sql.includes('INSERT INTO calendar_occurrence_records')) {
      stats.saved.push([params[2], JSON.parse(params[7])[0].name]);
      return [{}];
    }
    if (sql.includes('FROM system_config')) return [[{ timezone: 0 }]];
    if (sql.includes('SELECT id AS personId,name FROM persons')) {
      stats.missing.push(params);
      return [[{ personId: 'external', name: 'External' }]];
    }
    if (sql.includes('FROM persons WHERE id IN')) return [params.map(id => ({ id }))];
    if (sql.includes('organization_dictionary_locks')) return [[]];
    if (sql.includes('FROM admin_grants')) return [[{ person_id: 'external', legacy_admin_id: 'admin' }]];
    if (sql.includes('FROM calendar_reminder_receipts')) return [[]];
    if (sql.includes('INSERT INTO calendar_reminder_receipts')) {
      stats.receipts.push(...params[0]);
      return [{}];
    }
    assert.fail(sql);
  } };
  pool.withTransaction = work => work(db);
  t.mock.method(directory, 'catalog', async (connection, orgId, lock = false) => {
    assert.equal(connection, db);
    assert.equal(orgId, actor.organizationId);
    stats.catalogs.push(lock);
    return { people: Array.from({ length: 600 }, (_, i) => ({
      get personId() { stats.reads++; return 'p' + i; },
      name: (lock ? 'Locked' : stats.name) + i, hrId: 'h' + i, assignments: [{ departmentName: 'Department' }]
    })) };
  });
  return { db, stats };
}

test('同一人一个月内的 120 条私人日程只查找一次目录，新读取仍使用最新姓名', async t => {
  const events = Array.from({ length: 120 }, (_, i) =>
    event('event-' + i, actor.personId, '2032-01-' + String(1 + Math.floor(i / 4)).padStart(2, '0')));
  const { db, stats } = fixture(t, events);
  const query = { ...window, detailId: 'event-0', occurrenceDate: '2032-01-01' };
  for (const name of ['Now', 'Updated']) {
    stats.name = name;
    const rows = await calendar.listForActor(db, actor, query);
    assert.equal(rows.length, 120);
    assert.ok(rows.every(row => row.participantCount === 1 && row.attending));
    const [person] = rows.find(row => row.id === query.detailId).participants;
    assert.equal(person.name, name + '599');
    assert.equal(person.positions[0].department, 'Department');
    assert.equal(stats.missing.length, 0);
    t.diagnostic('120 条私人日程读取目录编号 ' + stats.reads + ' 次');
    assert.ok(stats.reads <= 600, '目录编号读取次数 ' + stats.reads);
    stats.reads = 0;
  }
  assert.deepEqual(stats.catalogs, [false, false]);
});

test('不覆盖历史名单，保留单次退出和未在目录中的私人日程创建人', async t => {
  const { db, stats } = fixture(t, [event('past'), event('left'), event('live')]);
  const query = { ...window, detailId: 'past', occurrenceDate: '2032-01-01' };
  stats.history.push({ event_id: 'past', occurrence_date: query.occurrenceDate,
    participants_json: [{ personId: actor.personId, name: 'Then', assignments: [] }],
    spec_json: { title: 'Saved', occurrenceDate: query.occurrenceDate, startAt: '2032-01-01T09:00:00Z', endAt: '2032-01-01T10:00:00Z' } });
  stats.exits.push({ event_id: 'left', person_id: actor.personId, scope: 'instance', occurrence_date: query.occurrenceDate });
  const items = await calendar.listForActor(db, actor, query);
  assert.deepEqual(items.map(row => row.id), ['live', 'past']);
  assert.equal(items[1].participants[0].name, 'Then');
  const { db: other, stats: external } = fixture(t, [event('mine', 'external')]);
  const [detail] = await calendar.listForActor(other, { ...actor, personId: 'external' }, { ...query, detailId: 'mine' });
  assert.equal(detail.participants[0].name, 'External');
  assert.deepEqual(detail.participants[0].positions, []);
  assert.deepEqual(external.missing, [['external']]);
});

test('提醒任务使用锁定后的成员目录，重复的目录外创建人只补查一次', async t => {
  const events = Array.from({ length: 20 }, (_, i) => event('e' + i, i < 12 ? actor.personId : 'external'));
  const { stats } = fixture(t, events);
  t.mock.method(require('../src/core/models/unifiedIdentity'), 'lockActiveBusinessSubjects', async () => {});
  const notices = [];
  t.mock.method(require('../src/modules/audit/models/notification'), 'batchCreate', async items => notices.push(...items));
  const result = await reminders.processOrganization('org', Date.parse('2032-01-01T09:00:00Z'));
  assert.equal(result.created, events.length);
  assert.deepEqual(notices.map(row => [row.targetId, row.recipientType, row.recipientId]),
    events.map(({ id }, i) => i < 12 ? [id, 'user', 'h599'] : [id, 'admin', 'admin']));
  assert.deepEqual(stats.receipts.map(row => [row[2], row[3]]), events.map(row => [row.id, row.creator_person_id]));
  assert.deepEqual(stats.catalogs, [false, true]);
  assert.deepEqual(stats.saved, events.map((row, i) => [row.id, i < 12 ? 'Locked599' : 'External']));
  t.diagnostic('20 条到期提醒读取目录编号 ' + stats.reads + ' 次，补查参数 ' + stats.missing.flat().length + ' 个');
  assert.ok(stats.reads <= 1800, '目录编号读取次数 ' + stats.reads);
  assert.deepEqual(stats.missing, [['external']]);
});
