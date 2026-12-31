'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');
require.cache[require.resolve('../src/config/db')] = { loaded: true, exports: {} };
const { project } = require('../src/modules/audit/models/notificationFacts');

const actor = { assignmentId: 'job', personId: 'member' };
const snapshot = JSON.stringify({ ...actor, organizationId: 'org', personName: 'Historical', assignmentKind: 'staff',
  departmentId: 'dep', identityCategoryId: 'role' });

function page() {
  const rows = [], tables = {
    audit_submissions: [], audit_submission_steps: [], audit_events: [], venue_bookings: [],
    hr_profile_records: [{ id: 'record', hr_id: 'member', person_id: 'member', name: 'Profile', audit_status: 'approved',
      reviewed_at: '2026-12-01 00:00:00' }],
    org_hr_profile_migrations: [{ id: 'migration', status: 'executed', source_name: 'Source', target_name: 'Target' }],
    result_publications: [], pub_view_rules: [], absolute_time_record_reviews: []
  };
  const prepared = { scoringFacts: new Map(), calendarFacts: new Map() };
  function add(type, target, key) {
    rows.push({ id: 'notice-' + rows.length, type, target_id: target, recipient_type: 'user', recipient_id: 'member',
      event_key: key + ':user:member' });
  }
  for (let i = 0; i < 4; i++) {
    const id = 'submission-' + i;
    tables.audit_submissions.push({ id, submitted_assignment_id: 'job', title: id, status: 'approved' });
    for (const round of [1, 2]) {
      for (const order of [1, 2]) {
        const status = order === 1 ? 'progress' : round === 1 ? 'rejected' : 'approved';
        add('submission_' + status, id, 'audit:' + id + ':' + round + ':' + order + ':' + status);
        tables.audit_submission_steps.push({ submission_id: id, round, sort_order: order, step_name: id + '-' + round + '-' + order });
        tables.audit_events.push({ submission_id: id, round, step_index: order,
          event_type: status === 'rejected' ? 'reject' : 'approve', comment: 'reason-' + i });
      }
    }
    for (let j = 0; j < 3; j++) {
      const key = 'booking-' + i + '-' + j;
      add('booking_approved', key, 'venue:' + key);
      tables.venue_bookings.push({ id: key, title: key, venue_id: 'v', venue_name: 'Room', status: 'approved',
        creator_person_id: 'member', creator_assignment_id: 'job', creator_org_id: 'org', creator_context_snapshot: snapshot,
        time_start: '2026-12-01 12:00:00', time_end: '2026-12-01 13:00:00' });
    }
  }
  tables.absolute_time_record_reviews.push({ table_name: 'venue_bookings', column_name: 'time_end',
    primary_record_id: 'booking-0-0', raw_value: '2026-12-01 13:00:00' });
  add('hr_profile_approved', 'member', 'hr-profile-review:record:2026-12-01 00:00:00');
  add('hr_profile_migration', 'migration', 'hr-migration:1');
  for (let i = 0; i < 6; i++) {
    const id = 'pub-' + i, activity = 'activity-' + i;
    add('score_results_published', id, 'publication:' + id);
    tables.result_publications.push({ id, name: 'Results', activity_id: activity });
    tables.pub_view_rules.push({ publication_id: id, department_id: 'dep', identity_id: 'role', assignment_kind: 'staff',
      grantee_department_id: 'dep', grantee_identity_id: 'role', nature_ids: '["staff"]' });
    add('score_activity_started', activity, 'score:' + activity);
    prepared.scoringFacts.set(activity, { businessTitle: 'Start' });
  }
  for (let i = 0; i < 7; i++) {
    const id = 'calendar-' + i;
    add('calendar_reminder', id, 'calendar:' + id);
    prepared.calendarFacts.set('calendar:' + id, { businessTitle: id });
  }
  add('account_security', 'member-account', 'account-security:wechat-recovered:done');
  return { rows, prepared, tables };
}

test('50 条混合通知保留原顺序、历史事件、逐条授权及查询顺序', async t => {
  const { rows, prepared, tables } = page();
  const reads = [], checks = [];
  const counts = { type: 0, target_id: 0, event_key: 0, parses: 0 };
  const parse = JSON.parse;
  t.mock.method(JSON, 'parse', (value, reviver) => {
    if (value === snapshot) counts.parses++;
    return parse(value, reviver);
  });
  const measured = rows.map(row => {
    const result = { ...row };
    for (const field of ['type', 'target_id', 'event_key']) {
      Object.defineProperty(result, field, { enumerable: true, get() { counts[field]++; return row[field]; } });
    }
    return result;
  });
  const connection = { async query(sql, params) {
    const table = sql.match(/FROM (\w+)/)[1];
    const ids = params.find(Array.isArray);
    assert.equal(ids.length, new Set(ids).size);
    reads.push([table, params]);
    return [tables[table]];
  } };
  const access = { detailAllowed(resource, related) {
    checks.push([resource.type, resource.id, related]);
    return true;
  } };
  const output = await project(connection, measured, actor, 'org', access, prepared);
  assert.equal(output.length, 50);
  assert.deepEqual(output.map(row => row.id), rows.map(row => row.id));
  assert.deepEqual(reads.map(([table]) => table), Object.keys(tables));
  assert.deepEqual(checks, [
    ...rows.filter(row => row.type.startsWith('submission_')).map(row => ['audit.submissions', row.target_id, true]),
    ...tables.venue_bookings.map(row => ['venue.bookings', row.id, true]),
    ['hr.profileMigration', 'migration', false],
    ...tables.result_publications.flatMap(row => [
      ['scoring.currentActivity', row.activity_id, true], ['scoring.publishedResults', row.id, true]
    ])
  ]);
  assert.deepEqual(output[1].displayFacts.event, { roundOrder: 1, rejectedStepOrder: 2,
    rejectedStepName: 'submission-0-1-2', reason: 'reason-0' });
  assert.equal(output[3].displayFacts.event.completedStepName, 'submission-0-2-2');
  assert.equal(output[4].displayFacts.applicantName, 'Historical');
  assert.equal(output[4].displayFacts.endTimeReviewStatus, 'review_required');
  assert.equal(output[28].displayFacts.event.status, 'approved');
  assert.equal(output[29].displayFacts.targetOrganizationName, 'Target');
  assert.equal(output[30].publicationActivityId, 'activity-0');
  assert.equal(output[31].displayFacts.businessTitle, 'Start');
  assert.equal(output[48].displayFacts.businessTitle, 'calendar-6');
  assert.equal(output[49].displayFacts.event.subtype, 'wechat_recovered');
  // 包含最终复制给客户端的各一次字段读取。避免按每类通知重新遍历全页。
  assert.ok(counts.type <= rows.length * 4);
  assert.ok(counts.target_id <= rows.length * 5);
  const keyed = rows.filter(row => row.type.startsWith('submission_')
    || ['hr_profile_approved', 'calendar_reminder', 'account_security'].includes(row.type));
  assert.equal(counts.event_key, rows.length + keyed.length);
  // 授权和展示各自解析一次，不复用权限判断。
  assert.equal(counts.parses, tables.venue_bookings.length * 2);
});
