'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
require.cache[require.resolve('../src/config/db')] = { loaded: true, exports: {} };
process.env.AUTH_IDENTITY_SECRET = require('node:crypto').randomBytes(48).toString('hex');
const calendar = require('../src/core/models/calendar');
const occurrences = require('../src/core/services/calendarOccurrences');
const policy = require('../src/core/services/calendarPolicy');

test('日程窗口内只展开实际使用的参与名单，保留历史快照、取消记录和跨窗详情', async t => {
  const directory = require('../src/core/models/contactDirectory');
  const people = Array.from({ length: 600 }, (_, i) => ({ personId:'person' + i, name:'n' + i, assignments:[] }));
  const actor = { personId:'person599', organizationId:'test' };
  const viewer = { personId:'person0', organizationId:'test' };
  const day = '2032-01-02';
  const window = { from:day + 'T00:00:00Z', to:'2032-01-03T00:00:00Z' };
  const event = (id, date) => ({
    id, org_id: 'test', creator_person_id:viewer.personId, creator_context_json:viewer, source_kind:'manual',
    visibility:'organization', status:'active', version:1, targets_json:[{type:'people',personIds:[actor.personId]}],
    spec_json: occurrences.normalizeSpec({ title:id, startDate:date, endDate:date, startTime:'09:00', endTime:'10:00',
      allDay:false, recurrence:{ frequency:'none' } }, 0)
  });
  const events = Array.from({length:200}, (_,i) => event('off'+i, '2032-03-05'));
  events.push(event('active', day), event('recorded', day), event('cancelled', day));
  const history = ['recorded','cancelled'].map(id => ({ event_id:id, occurrence_date:day, participants_json:[actor],
    spec_json:{ title:'saved', occurrenceDate:day, startAt:day+'T11:00:00Z', endAt:day+'T12:00:00Z' } }));
  const db = { async query(sql) {
    if (sql.includes('FROM calendar_events')) return [events];
    if (sql.includes('FROM calendar_occurrence_records')) return [history];
    if (sql.includes('FROM calendar_exceptions')) return [[{ event_id:'cancelled', occurrence_date:day, version:2,
      scope:'instance', action:'cancel', spec_json:null }]];
    if (sql.includes('FROM calendar_rules') || sql.includes('FROM calendar_exits')) return [[]];
    if (sql.includes('FROM system_config')) return [[{timezone:0}]];
    assert.fail(sql);
  } };
  t.mock.method(directory, 'catalog', async () => ({people}));
  const selected = t.mock.method(policy, 'selectedAssignments', () => people.map(person => ({person})));
  const list = await calendar.listForActor(db, actor, window);
  assert.deepEqual(list.map(item => [item.id, item.title, item.participantCount]),
    [['active', 'active', people.length], ['recorded', 'saved', 1]]);
  assert.equal(selected.mock.callCount(), 1);
  selected.mock.resetCalls();
  const detail = await calendar.listForActor(db, actor, { ...window, detailId:'off0', occurrenceDate:'2032-03-05' });
  assert.deepEqual(detail.map(item => item.id), ['active','recorded','off0']);
  assert.equal(detail[2].participants.length, people.length);
  assert.equal(selected.mock.callCount(), 2);
});
