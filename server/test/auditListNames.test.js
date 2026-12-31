'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const org = 'org';
const reads = [];
let version = 1;
const pool = { async query(sql, params) {
  assert.match(sql, /FROM hr_info h\s+WHERE h\.id IN \([?,]+\) AND h\.org_id = \?/);
  assert.match(sql, /AND EXISTS \(\s*SELECT 1 FROM organization_memberships om\s+WHERE om\.legacy_hr_id = h\.id AND om\.org_id = h\.org_id AND om\.status = 'active'/);
  assert.match(sql, /ORDER BY h\.name$/);
  assert.equal(sql.match(/\?/g).length, params.length);
  assert.equal(params.at(-1), org);
  const ids = params.slice(0, -1);
  const full = sql.includes('SELECT h.*');
  if (!full) assert.match(sql, /^SELECT h\.id, h\.name FROM hr_info h/);
  const rows = ids.map(id => {
    const base = { id, name: 'Name-' + version + '-' + id };
    if (!full) return base;
    return { ...base, student_id: 'sample', department_id: 'dept', work_group_id: 'group', identity_id: 'role',
      org_id: org, created_at: '2026-04-08 19:00:00', updated_at: '2026-12-09 11:00:00' };
  });
  reads.push({ ids, full });
  return [rows];
} };
require.cache[require.resolve('../src/config/db')] = { loaded: true, exports: pool };
require.cache[require.resolve('../src/modules/audit/utils/fileSecurity')] = { loaded: true, exports: {} };
const { orgStorage } = require('../src/utils/orgContext');
const hr = require('../src/core/models/hrInfo');
const ids = Array.from({ length: 25 }, (_, i) => 'h' + i);
const requests = Array.from({ length: 100 }, (_, i) => ({
  id: 'r' + i, submission_id: 's' + i, submitted_by: ids[i % ids.length], title: 'Title ' + i,
  submitted_context_snapshot: i === 0 ? { systemRole: 'super_admin', name: 'Historical' } : null
}));
require('../src/core/services/currentActor').resolveCurrentActor = async () => ({ ok: true, actor: { type: 'user', id: 'reviewer' } });
require('../src/modules/audit/services/auditAssignmentContext').resolveActorAssignment = async () => ({ assignment_id: 'job' });
require('../src/modules/audit/models/auditManagementAuthorization').filterRelatedSubmissions = async (orgId, ref, rows) => {
  assert.equal(orgId, org);
  return rows;
};
require('../src/modules/audit/models/auditSubmission').getOwnHistory = async (job, limit, offset) => {
  assert.equal(job, 'job');
  return { rows: requests.slice(offset, offset + limit), mySteps: [] };
};
require('../src/modules/audit/models/auditSubmissionStep').getPendingByApprover = async () => requests.slice(0, 50);
require('../src/modules/audit/models/auditFlowTemplate').getById = async () => ({ is_active: 1, starter_type: 'self' });
require('../src/modules/audit/models/auditFlowTemplateStep').getByTemplateId = async () => [{
  id: 'step', action_type: 'pass', sort_order: 1, conditions: [{ template_step_id: 'step', condition_type: 'person',
    person_hr_ids: 'h1,h2', assignment_ids: 'a1,a2' }]
}];
const router = require('../src/modules/audit/routes/auditUser');

async function read(path, body = {}) {
  const run = router.stack.find(item => item.route?.path === path).route.stack[0].handle;
  let value;
  await orgStorage.run(org, () => run({ body }, { json(data) { value = data; } }));
  assert.equal(value.status, 'success', value.message);
  return value;
}

test('待审批、审批历史和模板预览每页仅批量读取一次当前姓名，保留历史姓名', async () => {
  const pending = await read('/listPendingApprovals');
  assert.equal(pending.pending.length, 50);
  assert.equal(pending.pending[0].submitterName, 'Historical');
  assert.equal(pending.pending[25].submitterName, 'Name-1-h0');
  for (const offset of [0, 50, 100]) {
    version++;
    const { items } = await read('/listMyApprovalHistory', { limit: 50, offset });
    assert.deepEqual(items.map(row => row.submitterName), requests.slice(offset, offset + 50)
      .map(row => 'Name-' + version + '-' + row.submitted_by));
  }
  const { steps } = await read('/previewTemplateSteps', { templateId: 'flow' });
  assert.match(steps[0].approverDesc, /Name-4-h1.*Name-4-h2/);
  assert.deepEqual(reads.map(row => row.ids), [ids, ids, ids, ['h1', 'h2']]);
  assert.ok(reads.every(row => !row.full));
});

test('完整成员查询保留原字段，姓名查询只取两列，两者遇到空名单均不查库', async () => {
  reads.length = 0;
  await orgStorage.run(org, async () => {
    assert.deepEqual(await hr.getByIds([]), []);
    assert.deepEqual(await hr.getNamesByIds([]), []);
    assert.equal(reads.length, 0);
    const members = await hr.getByIds(['h1']);
    const names = await hr.getNamesByIds(['h1']);
    assert.equal(members[0].department_id, 'dept');
    assert.deepEqual(names, [{ id: members[0].id, name: members[0].name }]);
    assert.deepEqual(reads.map(row => row.full), [true, false]);
  });
});
