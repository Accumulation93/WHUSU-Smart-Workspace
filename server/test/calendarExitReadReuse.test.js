'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');
require.cache[require.resolve('../src/config/db')] = { loaded: true, exports: {} };
const calendar = require('../src/core/models/calendar');
const directory = require('../src/core/models/contactDirectory');
const policy = require('../src/core/services/calendarPolicy');
const occurrences = require('../src/core/services/calendarOccurrences');

const actor = { organizationId: 'org', personId: 'p599', assignmentId: 'a599' };
const window = { from: '2032-01-01T00:00:00Z', to: '2032-04-01T00:00:00Z' };
const day = '2032-02-02';
const weekly = { id: 'weekly', status: 'active', visibility: 'organization', version: 1, org_id: 'org', source_kind: 'manual',
  creator_person_id: 'p0', creator_context_json: { organizationId: 'org', personId: 'p0', assignmentId: 'a0' },
  targets_json: [{ type: 'scope', departmentIds: ['d'] }],
  spec_json: occurrences.normalizeSpec({ title: 'Weekly', startDate: '2032-01-05', endDate: '2032-01-05',
    startTime: '09:00', endTime: '10:00', recurrence: { frequency: 'weekly', weekdays: [1], count: 12 } }, 0) };
const people = Array.from({ length: 600 }, (_, i) => ({ personId: 'p' + i, name: 'Member ' + i,
  assignments: [{ id: 'a' + i, nature: 'staff', departmentId: 'd', identityCategoryId: 'i' }] }));
const catalog = { people, departmentIds: ['d'], identityCategoryIds: ['i'], natureIds: ['staff'], workGroupIds: [], fields: [] };

function fixture(t, exits, history = []) {
  t.mock.method(Date, 'now', () => Date.parse('2032-01-01T00:00:00Z'));
  t.mock.method(directory, 'catalog', async () => catalog);
  return { async query(sql, params) {
    if (sql.includes('FROM system_config')) return [[{ timezone: 0 }]];
    assert.equal(params[0], actor.organizationId);
    if (sql.includes('FROM calendar_events')) return [[weekly]];
    if (sql.includes('FROM calendar_occurrence_records')) return [history];
    if (sql.includes('FROM calendar_exits')) return [exits];
    if (/FROM calendar_(rules|exceptions)/.test(sql)) return [[]];
    assert.fail(sql);
  } };
}

test('600 人、12 场周会的退出判断只查看本人记录，人数与三种退出范围相符', async t => {
  const exits = Array.from({ length: 60 }, (_, i) => ({ event_id: weekly.id, person_id: 'p' + (i + 1),
    scope: ['series', 'instance', 'following'][i % 3], occurrence_date: day }));
  const db = fixture(t, exits);
  const original = policy.hasExited;
  let candidates = 0;
  t.mock.method(policy, 'hasExited', (rows, personId, date) => {
    candidates += rows.length;
    return original(rows, personId, date);
  });
  const items = await calendar.listForActor(db, actor, window);
  assert.deepEqual(items.map(item => item.participantCount), [580, 580, 580, 580, 540, 560, 560, 560, 560, 560, 560, 560]);
  assert.equal(candidates, exits.length * items.length);
});

test('同一人的多次退出按场次生效，保留历史名单顺序，再次读取使用最新记录', async t => {
  t.mock.method(require('../src/core/services/personReference'), 'personReference', (org, id) => id);
  const exits = [day, '2032-02-16'].map(occurrence_date => ({
    event_id: weekly.id, person_id: 'p1', scope: 'instance', occurrence_date
  }));
  const history = [{ event_id: weekly.id, occurrence_date: day, participants_json: [599, 1, 2].map(i => ({
    personId: 'p' + i, name: 'Then ' + i, assignments: []
  })), spec_json: { title: 'Saved', occurrenceDate: day, startAt: day + 'T09:00:00.000Z', endAt: day + 'T10:00:00.000Z' } }];
  const db = fixture(t, exits, history);
  const input = { ...window, detailId: weekly.id, occurrenceDate: day };
  const items = await calendar.listForActor(db, actor, input);
  assert.deepEqual(items[4].participants.map(person => person.name), ['Then 599', 'Then 2']);
  assert.deepEqual(items.slice(4, 8).map(item => item.participantCount), [2, 600, 599, 600]);
  exits.push({ event_id: weekly.id, person_id: actor.personId, scope: 'following', occurrence_date: day });
  const remaining = await calendar.listForActor(db, actor, window);
  assert.deepEqual(remaining, items.slice(0, 4));
});

test('单独读取参与名单时保留同一人的多项任职，单次退出只影响当场', () => {
  const extra = { ...people[1].assignments[0], id: 'second' };
  const second = { ...people[1], assignments: [...people[1].assignments, extra] };
  const current = { ...catalog, people: [people[0], second, people[2]] };
  const exits = [{ personId: 'p1', scope: 'instance', occurrenceDate: day }];
  const event = calendar.decode(weekly);
  assert.deepEqual(calendar.members(event, current, exits, day), [people[0], people[2]]);
  assert.deepEqual(calendar.members(event, current, exits, '2032-02-09'), current.people);
});
