'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

// 数据库与已授予的字段由内存提供。走真实路由、目录分组、导出和工作簿读写。
process.env.JWT_SECRET = require('node:crypto').randomBytes(48).toString('hex');
const pool = { withTransaction: run => run(pool) };
require.cache[require.resolve('../src/config/db')] = { loaded: true, exports: pool };
const { orgStorage } = require('../src/utils/orgContext');
const { parseWorkbookTables } = require('../src/utils/excelFile');
const org = 'export-org';
const grants = {
  a: ['name', 'assignments', 'profile:x'],
  b: ['name', 'studentId', 'assignments', 'profile:y'],
  c: ['name'],
  d: ['name', 'assignments', 'profile:z']
};
require('../src/core/services/authorizationSession').createAuthorizationSession = async () => ({
  revision: 1, mode: 'enforced',
  hasExplicitEntry: capability => capability === 'hr.people.export',
  queryScope: () => ({ sql: 'c.org_id = ?', params: [org] }),
  check: ({ capability, resource }) => ({
    allowed: capability === 'hr.people.export',
    fields: resource.assignment?.id === 'a三部' ? ['name'] : grants[resource.id]
  })
});
const router = require('../src/core/routes/hr');
const handler = router.stack.find(layer => layer.route?.path === '/exportHrAssignmentTable').route.stack[0].handle;
const { basics } = require('../src/core/models/hrAuthorization');

function member(id, department, status = 'active') {
  return { id, name: id, person_id: 'p-' + id, org_id: org, student_id: 'test-' + id, membership_status: status,
    assignment_id: department ? id + department : null, assignment_kind: 'staff', assignment_nature_name: '正式',
    assignment_department_name: department, assignment_identity_name: '成员', assignment_work_group_name: department + '组' };
}

async function exportRows({ includeProfile = true, extra = true, format } = {}) {
  const rows = [member('a', '一部'), ...(extra ? [member('a', '二部'), member('a', '三部')] : []),
    member('b', ''), member('c', '三部'), member('d', '四部', 'left')];
  const calls = { template: 0, fields: 0, values: 0, fieldIds: 0 };
  require('../src/core/models/hrProfileTemplate').getActiveSnapshot = async () => {
    calls.template++;
    return { id: 'template' };
  };
  require('../src/core/models/hrProfileField').getByTemplateId = async () => {
    calls.fields++;
    return ['y', 'x', 'z'].map(id => ({ get id() { calls.fieldIds++; return id; }, label: id }));
  };
  pool.query = async (sql, params) => {
    if (sql.startsWith('SELECT role FROM auth_sessions')) return [[{ role: 'admin' }]];
    if (sql.startsWith('WITH c AS')) return [rows];
    assert.match(sql, /FROM hr_profile_records r/);
    assert.deepEqual(params, [org, ['a', 'b', 'c'], ['y', 'x']]);
    calls.values++;
    return [[
      { hr_id: 'a', field_id: 'x', field_value: '甲' },
      { hr_id: 'a', field_id: 'y', field_value: '不展示' },
      { hr_id: 'b', field_id: 'x', field_value: '不展示' },
      { hr_id: 'b', field_id: 'y', field_value: '乙' }
    ]];
  };
  const req = { unifiedAuthorization: { reference: { organizationId: org } }, body: { includeProfile, format } };
  const result = await orgStorage.run(org, () => handler(req, { json: value => value }));
  assert.equal(result.status, 'success');
  const table = format === 'xlsx'
    ? (await parseWorkbookTables(Buffer.from(result.fileBase64, 'base64')))[0].table
    : [result.headers, ...result.rows];
  return { table, calls };
}

test('任职表逐行保留兼任和无任职人员，按人裁剪列，工作簿与直接返回的内容一致', async () => {
  const { table, calls } = await exportRows();
  assert.deepEqual(table, [
    ['姓名', '学号', '工作角色性质', '部门', '身份类别', '职能组', 'y', 'x'],
    ['a', '', '正式', '一部', '成员', '一部组', '', '甲'],
    ['a', '', '正式', '二部', '成员', '二部组', '', '甲'],
    ['b', 'test-b', '', '', '', '', '乙', ''],
    ['c', '', '', '', '', '', '', '']
  ]);
  assert.deepEqual((await exportRows({ format: 'xlsx' })).table, table);
  const single = await exportRows({ extra: false });
  assert.equal(single.table.length, table.length - 1);
  assert.deepEqual(single.calls, calls, '兼任只增加任职行，同一成员的补充字段不再重新取值');
  assert.deepEqual([calls.template, calls.fields, calls.values], [1, 1, 1]);
  const basic = await exportRows({ includeProfile: false });
  assert.deepEqual(basic.table, table.map(row => row.slice(0, 6)));
  assert.deepEqual(basic.calls, { template: 0, fields: 0, values: 0, fieldIds: 0 });
});

test('人员目录仍按原顺序提供全部任职及四组去重摘要，未显示任职时不附加摘要', () => {
  const row = { id: 'a', name: '甲' };
  const assignments = ['一部', '二部'].map(department => ({
    department, identityCategoryName: '成员', assignmentNature: 'staff', workGroup: '甲组'
  }));
  assert.deepEqual(basics({ row, assignments, fields: new Set(grants.a) }), {
    id: 'a', name: '甲', assignments, assignmentCount: 2,
    assignmentNatures: ['staff'], departments: ['一部', '二部'], identities: ['成员'], workGroups: ['甲组']
  });
  assert.deepEqual(basics({ row, assignments, fields: new Set(['name']) }), { id: 'a', name: '甲' });
});
