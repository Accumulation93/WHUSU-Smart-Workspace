'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');
const org = 'org';
const reference = { organizationId: org };
const db = { withTransaction: run => run(db) };
require.cache[require.resolve('../src/config/db')] = { loaded: true, exports: db };
require.cache[require.resolve('../src/modules/audit/utils/fileSecurity')] = { loaded: true, exports: {} };
const { orgStorage } = require('../src/utils/orgContext');
const assignments = require('../src/modules/audit/services/auditAssignmentContext');
const job = { org_id: org, department_id: 'dept', department_name: 'Dept', identity_id: 'role',
  identity_name: 'Member', person_id: 'person', hr_id: 'member', membership_id: 'membership',
  assignment_id: 'assignment', assignment_kind: 'staff' };
require('../src/core/services/currentActor').resolveCurrentActor = async () => ({ ok: true, actor: { type: 'user', id: job.hr_id } });
assignments.resolveActorAssignment = async () => job;
require('../src/core/services/authorizationManagement').referenceFromRequest = () => reference;
const user = require('../src/modules/audit/routes/auditUser');
const admin = require('../src/modules/audit/routes/auditAdmin');

const now = '2026-12-08 12:00:00';
const earlier = '2026-12-07 11:00:00';
const operator = assignments.assignmentSnapshot(job, { contextId: 'reviewer' });
const fields = ['id', 'submission_number', 'title', 'description', 'type', 'status', 'submitted_by',
  'current_step_index', 'created_at', 'updated_at'];
const rows = Array.from({ length: 50 }, (_, i) => ({
  id: 'request-' + (99 - i), submission_number: 'N' + i, type: 'template', title: 'Meeting ' + i,
  description: 'Room request ' + i, status: 'approved', submitted_by: 'h' + i, current_step_index: 1,
  created_at: earlier, updated_at: now, org_id: org, template_id: 'template', submitted_person_id: 'p' + i,
  submitted_assignment_id: 'a' + i, submitted_context_snapshot: assignments.assignmentSnapshot({
    ...job, assignment_id: 'a' + i, person_id: 'p' + i, membership_id: 'm' + i
  }), resubmit_mode: 'fresh', previous_reject_step_index: 1
}));
const events = ['approve', 'reject'].flatMap((event_type, index) => rows.map(row => ({
  submission_id: row.id, sort_order: 1, event_type, processed_at: index ? earlier : now,
  comment: event_type, operator_person_id: job.person_id, operator_assignment_id: job.assignment_id,
  operator_context_snapshot: index ? JSON.stringify(operator) : operator
})));

test('申请列表与审批历史保留分页、已读状态和历次处理信息，仅取列表使用的列', async () => {
  const scopes = [], checks = [];
  require('../src/core/services/authorizationSession').createAuthorizationSession = async () => ({
    mode: 'enforced',
    queryScope(resource, capability, options) {
      scopes.push([resource.resourceType, capability, options?.businessGranted]);
      return { sql: 's.org_id=?', params: [org] };
    },
    check({ resource }) { checks.push(resource.id); return { allowed: true }; }
  });
  db.query = async (sql, params) => {
    if (sql.includes('FROM audit_submissions s')) {
      const history = sql.includes('my_last_action_at');
      const own = sql.includes('AND submitted_by = ?');
      assert.deepEqual(params, history ? [job.assignment_id, org, org, org, 50, 50]
        : own ? [org, org, job.hr_id, job.assignment_id, 50, 50] : [org, org, 50, 50]);
      if (own) assert.match(sql, /JSON_EXTRACT\(submitted_context_snapshot/);
      if (history) {
        assert.match(sql, /handled_step\.processed_context_snapshot/);
        assert.match(sql, /MAX\(e\.created_at\) AS my_last_action_at/);
      }
      const select = sql.split('FROM audit_submissions s')[0];
      assert.doesNotMatch(select, /s\.\*/);
      const names = Array.from(select.matchAll(/\bs\.([a-z_]+)/g), m => m[1]);
      assert.deepEqual(names.slice().sort(), fields.slice().sort());
      const data = rows.map(row => {
        const source = own ? { ...row, submitted_by: job.hr_id, submitted_person_id: job.person_id,
          submitted_assignment_id: job.assignment_id, submitted_context_snapshot: operator } : row;
        const item = Object.fromEntries(names.map(key => [key, source[key]]));
        if (history) item.my_last_action_at = now;
        return item;
      });
      return [data];
    }
    if (sql.includes('FROM audit_read_cursors')) {
      assert.deepEqual(params, [org, job.hr_id, rows.map(row => row.id)]);
      return [[{ submission_id: rows[0].id, last_read_status: 'approved', last_read_step_index: 1 }]];
    }
    if (sql.includes('FROM audit_events e')) {
      assert.deepEqual(params, [rows.map(row => row.id), job.assignment_id, org]);
      return [events];
    }
    if (sql.includes('FROM hr_info')) {
      return [rows.map(row => ({ id: row.submitted_by, name: 'Name ' + row.submitted_by }))];
    }
    assert.fail(sql);
  };
  async function read(router, path) {
    const run = router.stack.find(item => item.route?.path === path).route.stack[0].handle;
    const req = { body: { limit: 50, offset: 50 }, unifiedAuthorization: { reference } };
    let value;
    await orgStorage.run(org, () => run(req, { json(data) { value = data; } }));
    assert.equal(value.status, 'success', value.message);
    return value.items || value.submissions;
  }
  const mine = await read(user, '/listMySubmissions');
  const all = await read(admin, '/listAllAuditSubmissions');
  const history = await read(user, '/listMyApprovalHistory');
  assert.deepEqual(scopes, [true, false, true].map(granted => ['audit.submissions', 'audit.submissions.read', granted]));
  assert.deepEqual(checks, rows.map(row => row.id));
  assert.deepEqual([mine.length, all.length, history.length], [50, 50, 50]);
  rows.forEach((row, i) => {
    const common = { id: row.id, submissionNumber: row.submission_number, title: row.title, description: row.description,
      type: row.type, status: row.status, currentStepIndex: 1, createdAt: earlier, updatedAt: now };
    const author = { submittedBy: row.submitted_by, submitterName: 'Name ' + row.submitted_by };
    assert.deepEqual(mine[i], { ...common, resubmitMode: 'fresh', isUnread: i !== 0 });
    assert.deepEqual(all[i], { ...common, ...author, resubmitMode: 'fresh' });
    assert.deepEqual(history[i], { ...common, ...author, myLastActionAt: now,
      mySteps: ['approved', 'rejected'].map((status, j) => ({
        _key: i + j * rows.length, sortOrder: 1, status, processedAt: j ? earlier : now, comment: j ? 'reject' : 'approve',
        operatorPersonId: job.person_id, operatorAssignmentId: job.assignment_id, operatorContextSnapshot: operator
      })) });
  });
});
