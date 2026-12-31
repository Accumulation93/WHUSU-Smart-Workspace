'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

// 使用实际路由、资料值查询和逐人字段投影，在内存中替换其他读取。
process.env.JWT_SECRET = require('node:crypto').randomBytes(48).toString('hex');
const pool = {};
require.cache[require.resolve('../src/config/db')] = { loaded: true, exports: pool };
const { orgStorage } = require('../src/utils/orgContext');
const route = '/listHrProfileAdminData';
const handler = require('../src/core/routes/hrProfile').stack.find(layer => layer.route?.path === route).route.stack[0].handle;
const orgId = 'directory-org';

async function read(t, { count, legacy = false, empty = false, columns }) {
  const queries = [];
  let summaries = 0;
  let checks = 0;
  let parses = 0;
  const label = { toString() { summaries++; return 'Title'; } };
  const options = { toString() { parses++; return '["one","two"]'; } };
  const fields = [{ id: 'visible', label, required: 0, options_json: options }, { id: 'required', label: 'Required', required: 1 },
    { id: 'extra', label: 'Extra', required: 0 }];
  const people = Array.from({ length: count }, (_, i) => ({ id: 'h' + i, name: 'Name ' + i }));
  const records = empty ? [] : people.map((row, i) => ({ id: 'r' + i, hr_id: row.id, audit_status: 'pending' }));
  class MemberFields extends Set {
    has(key) {
      if (key.startsWith('profile:')) checks++;
      return super.has(key);
    }
  }
  const members = new Map(people.map((row, i) => [row.id, { row, admin: true, writableFields: new Set(), reviewFields: new Set(), reviewGrants: [],
    fields: new MemberFields(['name', 'reviewStatus', ...(columns?.[i] || ['visible', 'required']).map(id => 'profile:' + id)]) }]));
  t.mock.method(require('../src/core/models/hrAuthorization'), 'readDirectory', async (_, options, build) => build({ members }));
  t.mock.method(require('../src/core/models/hrInfo'), 'getMembershipDirectory', async () => people);
  t.mock.method(require('../src/core/models/personIdentityOverview'), 'listWechatBindingStatesByHrIds', async () => []);
  const departments = ['一部', '二部'];
  const join = t.mock.fn(Array.prototype.join);
  departments.join = join;
  t.mock.method(require('../src/core/models/unifiedIdentity'), 'listDirectoryAssignmentSummaries', async () =>
    new Map(people.map(row => [row.id, { departments, identities: [], workGroups: [], assignments: [] }])));
  t.mock.method(require('../src/core/models/hrProfileTemplate'), 'getByTemplateKey', async () => ({ id: 'template' }));
  t.mock.method(require('../src/core/models/hrProfileField'), 'getByTemplateId', async () => fields);
  t.mock.method(require('../src/core/models/hrProfileRecord'), 'getAll', async () => records);
  t.mock.method(require('../src/core/models/hrProfileReviewEvent'), 'listLatestSubmissionsByRecordIds', async () => new Map());
  const values = records.flatMap((row, i) => [
    ['extra', 0, 'extra'], ['required', 0, 'current'],
    ...(i % 4 === 3 ? [] : [['required', 1, ['next', null, ''][i % 4]]]),
    ['retired', 0, 'retired'], ['visible', 0, 'before-' + i], ['visible', 1, 'after-' + i]
  ].map(([field_id, is_pending, field_value]) => ({ record_id: row.id, field_id, is_pending, field_value })));
  pool.query = async (sql, params) => {
    queries.push({ sql, params });
    return [values];
  };
  const req = { path: route, body: {}, admin: {}, adminPermissions: {}, logger: { error: (_, info) => assert.fail(info.error) } };
  if (!legacy) req.unifiedAuthorization = { reference: { organizationId: orgId } };
  const result = await orgStorage.run(orgId, () => handler(req, { json: value => value }));
  assert.equal(result.status, 'success');
  return { rows: result.rows, template: result.template, summaries, queries, checks, parses, joins: join.mock.callCount() };
}

test('千人目录一次读出已生效和待审核值，仅按可见字段生成两份摘要', async t => {
  const count = 1000;
  const { rows, summaries, queries, checks, parses, joins, template } = await read(t, { count });
  assert.equal(checks, count * 3);
  assert.equal(parses, 1);
  assert.equal(joins, 0);
  assert.deepEqual(template.fields.map(field => field.id), ['visible', 'required']);
  assert.deepEqual(template.fields[0].options, ['one', 'two']);
  assert.equal(rows.length, count);
  rows.forEach((row, i) => {
    assert.equal(row.id, 'h' + i);
    assert.deepEqual(row.currentValues, { required: 'current', visible: 'before-' + i });
    const pending = { visible: 'after-' + i };
    if (i % 4 !== 3) pending.required = ['next', null, ''][i % 4];
    assert.deepEqual(row.pendingValues, pending);
    assert.equal(row.currentSummary, 'Title：before-' + i + '；Required：current');
    assert.equal(row.pendingSummary, 'Title：after-' + i + (i % 4 === 0 ? '；Required：next' : ''));
    const complete = i % 4 === 0 || i % 4 === 3;
    assert.deepEqual(row.missingRequiredFieldIds, complete ? [] : ['required']);
    assert.equal(row.isComplete, complete);
  });
  assert.deepEqual({ reads: queries.length, summaries }, { reads: 1, summaries: count * 2 });
  const [{ sql, params }] = queries;
  assert.match(sql, /SELECT record_id, field_id, field_value, is_pending\s+FROM hr_profile_record_values/);
  assert.match(sql, /is_pending IN \(0, 1\) AND org_id = \?/);
  assert.match(sql, /ORDER BY record_id, field_id, is_pending/);
  assert.deepEqual(params, [...rows.map((_, i) => 'r' + i), orgId]);
});

test('兼容管理入口保留原摘要、空值与未裁剪字段', async t => {
  const { rows, queries, parses, joins } = await read(t, { count: 2, legacy: true });
  assert.equal(joins, 2);
  assert.equal(parses, 1);
  assert.equal(rows[0].department, '一部、二部');
  assert.equal(rows[0].currentSummary, 'Title：before-0；Required：current；Extra：extra');
  assert.equal(rows[1].pendingSummary, 'Title：after-1');
  assert.deepEqual(rows[1].pendingValues, { required: null, visible: 'after-1' });
  assert.equal(queries.length, 1);
});

test('没有资料记录时不查资料值，保留成员及两个空集合', async t => {
  const { rows, queries, template } = await read(t, { count: 1, empty: true });
  assert.deepEqual(template.fields.map(field => field.id), ['visible', 'required']);
  assert.equal(queries.length, 0);
  assert.equal(rows.length, 1);
  assert.deepEqual(rows[0].currentValues, {});
  assert.deepEqual(rows[0].pendingValues, {});
  assert.equal(rows[0].pendingSummary, '');
});

test('表头按模板原顺序显示任一成员可见的字段，成员值和摘要只含各自字段', async t => {
  const { rows, template, checks } = await read(t, { count: 3, columns: [['extra'], ['required', 'visible'], []] });
  assert.equal(checks, 9);
  assert.deepEqual(template.fields.map(field => field.id), ['visible', 'required', 'extra']);
  assert.deepEqual(rows.map(row => row.currentValues), [{ extra: 'extra' }, { required: 'current', visible: 'before-1' }, {}]);
  assert.deepEqual(rows.map(row => row.pendingValues), [{}, { required: null, visible: 'after-1' }, {}]);
  assert.equal(rows[0].currentSummary, 'Extra：extra');
  assert.equal(rows[1].currentSummary, 'Title：before-1；Required：current');
  assert.deepEqual(rows.map(row => row.missingRequiredFieldIds), [[], ['required'], []]);
  assert.ok(rows.every(row => !Object.hasOwn(row, 'department')));
});

test('空目录不展示任何仅供成员查看的表头', async t => {
  const { rows, template, checks } = await read(t, { count: 0 });
  assert.deepEqual(rows, []);
  assert.deepEqual(template.fields, []);
  assert.equal(checks, 0);
});
