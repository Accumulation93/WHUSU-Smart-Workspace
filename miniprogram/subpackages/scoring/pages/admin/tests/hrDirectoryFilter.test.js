const assert = require('node:assert/strict');
const test = require('node:test');

global.wx = global.wx || { showToast() {} };
const {
  emptyHrProfileFilters,
  applyHrProfileFilters,
  tryParseDateValue,
  detectColumnDateType,
  validateProfileField
} = require('../modules/adminUtils');

test('多岗位组合筛选只允许同一岗位元组命中', () => {
  const rows = [{
    id: 'hr-1',
    name: '测试成员',
    studentId: '20260001',
    membershipStatus: 'active',
    assignmentCount: 2,
    auditStatus: 'approved',
    isComplete: true,
    accountState: 'active',
    wxBindStatus: 'bound',
    assignments: [
      { assignmentNature: 'staff', departmentId: 'dept-secretariat', department: '秘书处', identityCategoryId: 'identity-member', identityCategoryName: '成员', workGroup: '' },
      { assignmentNature: 'staff', departmentId: 'dept-rights', department: '权益部', identityCategoryId: 'identity-head', identityCategoryName: '负责人', workGroupId: 'group-research', workGroup: '调研组' }
    ]
  }];
  const filters = Object.assign(emptyHrProfileFilters(), {
    departments: ['dept-secretariat'],
    identities: ['identity-head']
  });
  assert.equal(applyHrProfileFilters(rows, filters).length, 0);
  filters.departments = ['dept-rights'];
  assert.equal(applyHrProfileFilters(rows, filters).length, 1);
});

test('岗位字段搜索与其他岗位筛选必须命中同一岗位元组', () => {
  const rows = [{
    id: 'member-1',
    name: '测试成员',
    studentId: '20260001',
    membershipStatus: 'active',
    assignmentCount: 2,
    auditStatus: 'approved',
    isComplete: true,
    accountState: 'bound',
    wxBindStatus: 'bound',
    assignments: [
      { assignmentNature: 'staff', departmentId: 'dept-secretariat', department: '秘书处', identityCategoryId: 'identity-member', identityCategoryName: '成员', workGroup: '' },
      { assignmentNature: 'staff', departmentId: 'dept-rights', department: '权益部', identityCategoryId: 'identity-head', identityCategoryName: '负责人', workGroup: '' }
    ]
  }];

  const filters = emptyHrProfileFilters();
  filters.searchField = 'department';
  filters.keyword = '秘书处';
  filters.identities = ['identity-head'];

  assert.strictEqual(applyHrProfileFilters(rows, filters).length, 0);
  filters.keyword = '权益部';
  assert.strictEqual(applyHrProfileFilters(rows, filters).length, 1);
});

test('同名岗位字典项只按组织内 ID 命中', () => {
  const rows = [{
    id: 'member-collision',
    name: '同名职能组成员',
    studentId: '20260002',
    membershipStatus: 'active',
    assignmentCount: 2,
    auditStatus: 'approved',
    isComplete: true,
    accountState: 'bound',
    wxBindStatus: 'bound',
    assignments: [
      { assignmentNature: 'staff', departmentId: 'dept-a', department: '甲部', identityCategoryId: 'identity-member', identityCategoryName: '成员', workGroupId: 'group-a', workGroup: '项目组' },
      { assignmentNature: 'staff', departmentId: 'dept-b', department: '乙部', identityCategoryId: 'identity-head', identityCategoryName: '负责人', workGroupId: 'group-b', workGroup: '项目组' }
    ]
  }];
  const filters = Object.assign(emptyHrProfileFilters(), {
    departments: ['dept-a'],
    identities: ['identity-head'],
    workGroups: ['group-a']
  });
  assert.equal(applyHrProfileFilters(rows, filters).length, 0);
  filters.departments = ['dept-b'];
  filters.workGroups = ['group-b'];
  assert.equal(applyHrProfileFilters(rows, filters).length, 1);
});

test('补充资料日期按字面取年月日、时间戳列归为日期时间且文本长度按 Unicode 码点计算', () => {
  assert.deepEqual(tryParseDateValue('2026/08/23'), { year: 2026, month: 8, day: 23 });
  const rawUtcTimestamp = ['2026-08-23', '11:10:16.000Z'].join('T');
  // 日期字段按字面取年月日：带时区偏移的时间戳不再被拒，日期取字面值。
  assert.deepEqual(tryParseDateValue(rawUtcTimestamp), { year: 2026, month: 8, day: 23 });
  // 列类型推断必须把时间戳列识别为日期时间，而不是文本。
  assert.equal(detectColumnDateType([rawUtcTimestamp]), 'datetime');
  assert.equal(detectColumnDateType(['2026/08/23', '2026-08-24']), 'date');
  assert.equal(detectColumnDateType(['2026/08/23', '待定']), '');
  assert.equal(tryParseDateValue('23/08/2026'), null);
  assert.equal(validateProfileField({ type: 'text', label: '昵称', maxLength: 1 }, '𠮷'), '');
  assert.notEqual(validateProfileField({ type: 'text', label: '昵称', maxLength: 1 }, '𠮷好'), '');
});

test('刷新人事与受限目录时，新部门职能组可选，旧组不再隐式筛掉当前成员', async t => {
  const session = require('../../../../../utils/orgSession');
  t.mock.method(session, 'beginRequest', () => ({}));
  t.mock.method(session, 'isRequestCurrent', () => true);
  const original = global.Behavior;
  let behavior;
  try {
    global.Behavior = definition => definition;
    behavior = require('../modules/hrInfoBehavior');
  } finally {
    if (original) global.Behavior = original;
    else delete global.Behavior;
  }
  const row = (id, role = id, groupName = '项目组') => ({
    id, hrId: id, name: '模拟' + id, assignmentCount: 1,
    assignments: [{ assignmentId: 'job-' + id, departmentId: id, department: id + '部', workGroupId: 'g' + id,
      workGroup: groupName, assignmentNature: 'n' + role, assignmentNatureLabel: '性质' + role,
      identityCategoryId: 'i' + role, identityCategoryName: '身份' + role }]
  });
  for (const method of ['loadHrProfileAdminData', 'loadHrGovernanceDirectory']) {
    let rows = [row('a'), row('b')];
    const page = {
      ...behavior.methods, data: { hrProfileFilters: { ...emptyHrProfileFilters(), keyword: '模拟' } },
      setData(values) { Object.assign(this.data, values); }, setLoading() {},
      async callCloud() { return { status: 'success', rows }; },
      async loadHrGovernanceRows() { return new Map(rows.map(value => [value.id, value])); },
      mergeHrGovernanceRows: values => values, applyHrGovernancePermissions: value => value,
      buildHrMemberActionState: () => ({ selectedHrMemberIds: [] })
    };
    const select = (field, value) => page.onHrProfileFilterGroupChange({ detail: { field, value } });
    await page[method]();
    select('departments', ['a']);
    select('workGroups', ['ga']);
    assert.deepEqual(page.data.hrProfileRows.map(item => item.id), ['a']);
    rows = [row('b')];
    await page[method]();
    assert.deepEqual(page.data.hrProfileActiveFilterChips, []);
    assert.deepEqual(page.data.hrProfileRows.map(item => item.id), ['b']);
    assert.deepEqual(page.data.hrProfileFilterOptions.workGroups.map(item => item.value), ['gb']);
    assert.equal(page.data.hrProfileFilters.keyword, '模拟');
    rows = [row('a'), row('b')];
    await page[method]();
    select('departments', ['a','b']);
    select('workGroups', ['ga','gb']);
    rows = [row('b')];
    await page[method]();
    assert.deepEqual(page.data.hrProfileFilters.departments, ['b']);
    assert.deepEqual(page.data.hrProfileFilters.workGroups, ['gb']);
    select('departments', []);
    rows = [row('a')];
    await page[method]();
    assert.deepEqual(page.data.hrProfileFilters.workGroups, []);
    assert.deepEqual(page.data.hrProfileRows.map(item => item.id), ['a']);
    rows = [row('a', 'a', 'a部 · 项目组'), row('b')];
    await page[method]();
    select('departments', ['a']);
    select('workGroups', ['ga']);
    select('assignmentNatures', ['na']);
    select('identities', ['ia']);
    const group = page.data.hrProfileActiveFilterChips.find(item => item.category === 'workGroups');
    assert.equal(group.label, '项目组');
    assert.equal(group.departmentName, 'a部');
    rows = [row('a', 'b'), row('b')];
    await page[method]();
    assert.deepEqual(page.data.hrProfileFilters.assignmentNatures, []);
    assert.deepEqual(page.data.hrProfileFilters.identities, []);
    assert.deepEqual(page.data.hrProfileRows.map(item => item.id), ['a']);
    select('departments', ['a','b']);
    assert.deepEqual(page.data.hrProfileFilterOptions.workGroups.map(item => item.value), ['ga','gb']);
    assert.deepEqual(page.data.hrProfileFilters.workGroups, ['ga']);
    select('workGroups', ['ga','gb']);
    select('departments', ['b']);
    select('workGroups', ['ga']);
    select('identities', ['ia']);
    assert.deepEqual(page.data.hrProfileFilters.workGroups, ['gb']);
    assert.deepEqual(page.data.hrProfileFilters.identities, []);
    assert.deepEqual(page.data.hrProfileRows.map(item => item.id), ['b']);
  }
});
