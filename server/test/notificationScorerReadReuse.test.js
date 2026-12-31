'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');
const work = require('../src/utils/requestWork');
const org = 'org-a';
const dueAt = '2030-01-02T03:04:05.000Z';
const staff = Array.from({ length: 760 }, (_, i) => {
  const member = Math.max(1, i);
  return { id: 'hr-' + member, person_id: 'person-' + member, assignment_id: 'job-' + i,
    name: 'Member ' + member, department_id: 'dep-' + i % 12, identity_id: 'role', work_group_id: null };
});
const byJob = new Map(staff.map(row => [row.assignment_id, row]));
const reads = [], tasks = [], recipients = [];
const actor = job => ({ type: 'user', id: 'hr-1', personId: 'person-1', assignmentId: job, contextId: 'ctx-' + job });
const pool = { async query(sql, params) {
  if (sql.includes('FROM score_activities')) {
    assert.deepEqual(params, ['activity', org]);
    return [[{ id: 'activity', is_paused: 0 }]];
  }
  assert.match(sql, /FROM organization_memberships om/);
  assert.equal((sql.match(/\?/g) || []).length, params.length);
  const where = sql.slice(sql.indexOf('WHERE'), sql.indexOf('ORDER BY')).replace(/\s*=\s*/g, '=');
  assert.match(where, /om\.org_id=\?/);
  assert.equal(params[0], org);
  let rows = staff;
  if (params.length > 1) {
    assert.match(where, /om\.org_id=\?[\s\S]*h\.id=\?[\s\S]*om\.person_id=\?[\s\S]*ma\.id=\?/);
    const [, id, personId, assignmentId] = params;
    rows = staff.filter(row => row.id === id && row.person_id === personId && row.assignment_id === assignmentId);
  } else {
    assert.doesNotMatch(where, /(?:h\.id|om\.person_id|ma\.id)=\?/);
  }
  reads.push({ params, count: rows.length });
  return [rows.map(row => ({ ...row }))];
} };
const connection = { async query(sql, params) {
  assert.match(sql, /SELECT DISTINCT type FROM notifications/);
  assert.deepEqual(params, [org, 'user', 'hr-1']);
  return [[{ type: 'score_activity_started' }, { type: 'score_deadline_24h' }]];
} };

function mock(name, exports) {
  require.cache[require.resolve('../src/' + name)] = { loaded: true, exports };
}
mock('config/db', pool);
mock('utils/logger', { logger: {} });
mock('modules/audit/models/notificationOutbox', {});
mock('modules/audit/models/notification', { async batchCreate(items) {
  recipients.push(...items.map(item => item.recipientId));
} });
mock('modules/audit/models/todoAuthorization', {
  prepareRelated: async () => () => true,
  async prepareRelatedAssignments(orgId, ids) {
    assert.equal(orgId, org);
    return new Map(ids.map(id => [id, { personId: byJob.get(id).person_id, allowed: () => true }]));
  }
});
mock('modules/scoring/services/scoringTaskService', {
  async getUserScoringTasks(user, date, current, allowed) {
    assert.equal(current.assignmentId, user.assignment_id);
    assert.equal(allowed({ id: 'target', targetKind: 'object' }), true);
    tasks.push(current.assignmentId);
    return [{ pendingCount: 1, activity: { id: user.assignment_id, name: user.name }, dueAt }];
  },
  async getUserScoringTask(user, activity, date, current, allowed) {
    assert.equal(current.assignmentId, user.assignment_id);
    assert.equal(allowed({ id: 'target', targetKind: 'object' }), true);
    tasks.push(current.assignmentId);
    return { pendingCount: 1, activity };
  }
});

const lifecycle = require('../src/modules/audit/models/notificationLifecycle');
const { processJob } = require('../src/modules/audit/services/notificationOutboxService');

function request(...jobs) {
  return work.run(async () => {
    work.getState().readOnly = true;
    return Promise.all(jobs.map(job => lifecycle.prepare(actor(job), org, {}, connection)));
  });
}

function expected(job, name = 'Member 1') {
  return { calendar: [], calendarFacts: new Map(), scoring: job ? [job] : [],
    scoringFacts: new Map(job ? [[job, { businessTitle: name, deadline: dueAt }]] : []),
    expiresAt: job ? Date.parse(dueAt) + 1 : Infinity };
}

test('760 条任职中个人通知只读当前任职，同一请求按任职复用，下一请求重新读取', async () => {
  const same = await request('job-0', 'job-0', 'job-1');
  assert.deepEqual(same, [expected('job-0'), expected('job-0'), expected('job-1')]);
  assert.deepEqual(tasks.slice().sort(), ['job-0', 'job-0', 'job-1']);
  assert.deepEqual(reads.map(read => read.count), [1, 1]);
  const none = await request(undefined);
  assert.deepEqual(none, [expected(undefined)]);
  assert.equal(reads.length, 2);
  assert.equal(tasks.length, 3);
  staff[0].name = 'Updated';
  const next = await request('job-0');
  assert.deepEqual(next, [expected('job-0', 'Updated')]);
  assert.deepEqual(reads, ['job-0', 'job-1', 'job-0'].map(job => ({ params: [org, 'hr-1', 'person-1', job], count: 1 })));
});

test('评分通知批量投递读取全组织所有任职，同一成员的两条任职只投递一次', async () => {
  reads.length = tasks.length = recipients.length = 0;
  await processJob({ org_id: org, event_key: 'activity:start', event_type: 'score_activity_started',
    payload_json: { targetId: 'activity' } });
  assert.deepEqual(reads, [{ params: [org], count: 760 }]);
  assert.deepEqual(tasks.slice().sort(), [...byJob.keys()].sort());
  assert.equal(recipients.length, 759);
  assert.deepEqual(new Set(recipients), new Set(staff.map(row => row.id)));
});
