const assert = require('node:assert/strict');
const test = require('node:test');

global.wx = global.wx || { showToast() {} };
const {
  emptyHrProfileFilters,
  emptyHrProfileFilterOptions,
  applyHrProfileFilters,
  tryParseDateValue,
  detectColumnDateType,
  validateProfileField
} = require('../modules/adminUtils');

test('学号检索和排序依据完整可见目录，切换目录或卸载后旧响应不能恢复旧选项', async t => {
  const session = require('../../../../../utils/orgSession');
  const previousBehavior = global.Behavior, previousWx = global.wx;
  global.wx = { ...previousWx, getStorageSync: () => '' };
  t.after(() => { global.wx = previousWx; });
  let directory, auth;
  try {
    global.Behavior = definition => definition;
    directory = require('../modules/hrInfoBehavior');
    auth = require('../modules/authPersonnelBehavior');
  } finally {
    if (previousBehavior) global.Behavior = previousBehavior;
    else delete global.Behavior;
  }
  const rows = [{ id: 'a', name: 'Alpha', membershipStatus: 'active' }, { id: 'b', name: 'Bravo', membershipStatus: 'active' }];
  const full = { status: 'success', rows: [rows[0], { ...rows[1], studentId: 'example' }] };
  const page = {
    ...directory.methods, ...auth.methods, _pageVisible: true,
    data: { activeTab: 'hrInfo', hrInfoMode: 'profiles', hasPermission: true,
      hrProfileFilters: emptyHrProfileFilters(), hrProfileFilterOptions: emptyHrProfileFilterOptions() },
    setData(updates) { Object.assign(this.data, updates); }, setLoading() {},
    async callCloud() { return full; },
    async loadHrGovernanceRows() { return new Map(rows.map(row => [row.id, row])); }
  };
  function checkOptions(allowed) {
    const { searchFields, sortModes } = page.data.hrProfileFilterOptions;
    assert.equal(searchFields.some(item => item.value === 'studentId'), allowed);
    assert.equal(sortModes.some(item => item.value === 'student_id_asc'), allowed);
  }
  checkOptions(false);
  await page.loadHrProfileAdminData();
  checkOptions(true);
  page.onHrProfileKeywordInput({ detail: { value: 'Alpha' } });
  page.onHrProfileFilterGroupChange({ detail: { field: 'membershipStatuses', value: ['active'] } });
  assert.deepEqual(page.data.hrProfileRows.map(row => row.id), ['a']);
  checkOptions(true);
  page.onHrProfileSearchFieldChange({ detail: { value: '2' } });
  page.onHrProfileSortChange({ detail: { value: '1' } });
  await page.loadHrProfileAdminData();
  assert.equal(page.data.hrProfileFilters.searchField, 'studentId');
  assert.equal(page.data.hrProfileFilters.sortMode, 'student_id_asc');
  assert.equal(page.data.hrProfileResultCount, 0);
  checkOptions(true);

  let finishRead;
  page.callCloud = () => new Promise(resolve => { finishRead = resolve; });
  const oldRequest = page.loadHrProfileAdminData();
  await page.loadHrGovernanceDirectory();
  finishRead(full);
  await oldRequest;
  checkOptions(false);
  assert.equal(page.data.hrProfileFilters.searchField, 'all');
  assert.equal(page.data.hrProfileFilters.sortMode, 'name_asc');
  assert.equal(page.data.hrProfileSearchFieldIndex, 0);
  assert.equal(page.data.hrProfileSortIndex, 0);
  assert.equal(page.data.hrProfileFilters.keyword, 'Alpha');
  assert.deepEqual(page.data.hrProfileFilters.membershipStatuses, ['active']);
  assert.deepEqual(page.data.hrProfileRows.map(row => row.id), ['a']);
  const pending = page.loadHrProfileAdminData();
  session.invalidateRequests(page);
  finishRead(full);
  await pending;
  checkOptions(false);
});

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

test('岗位性质按可见名称搜索，旧字段兼容，不能串岗或匹配内部编号', () => {
  const rows = [{ id: 'one', assignments: [
    { assignmentNature: 'internal-id', assignmentNatureLabel: '讲解员', departmentId: 'A',
      departmentName: '甲部门', identityName: '特邀成员', workGroupName: '场务组' },
    { assignmentKind: 'staff', departmentId: 'B', department: '乙部门' }
  ] }];
  const find = (searchField, keyword, departments = []) => applyHrProfileFilters(rows,
    { ...emptyHrProfileFilters(), searchField, keyword, departments }).length;
  for (const [field, label] of [['assignmentNature', '讲解员'], ['department', '甲部门'],
    ['identity', '特邀成员'], ['workGroup', '场务组']]) {
    assert.equal(find(field, label), 1);
    assert.equal(find('all', label), 1);
    assert.equal(find(field, label, ['B']), 0);
  }
  assert.equal(find('assignmentNature', 'internal-id'), 0);
  assert.equal(find('all', 'internal-id'), 0);
});

test('关键词、成员卡片和可批量操作的范围同时更新，离开后不接受旧输入', () => {
  const oldBehavior = global.Behavior;
  const oldComponent = global.Component;
  let directory, auth, control;
  try {
    global.Behavior = definition => definition;
    global.Component = definition => { control = definition; };
    directory = require('../modules/hrInfoBehavior');
    auth = require('../modules/authPersonnelBehavior');
    require('../components/hrDirectoryControls/hrDirectoryControls');
  } finally {
    if (oldBehavior) global.Behavior = oldBehavior;
    else delete global.Behavior;
    if (oldComponent) global.Component = oldComponent;
    else delete global.Component;
  }
  const patches = [];
  const page = {
    ...directory.methods, ...auth.methods, _pageVisible: true,
    data: { hrProfileFilters: emptyHrProfileFilters(), activeTab: 'hrInfo', hrInfoMode: 'profiles', hasPermission: true },
    _hrProfileRawRows: Array.from({ length: 1000 }, (_, i) => ({
      id: String(i), name: '示例' + i, canSelectForAuth: i !== 998, studentId: 'student' + i
    })),
    setData(patch) { patches.push(patch); Object.assign(this.data, patch); }
  };
  const input = value => control.methods.emitKeywordInput.call({
    triggerEvent(name, detail) {
      assert.equal(name, 'keywordinput');
      page.onHrProfileKeywordInput({ detail });
    }
  }, { detail: { value } });
  page.resetHrProfileFilters();
  assert.equal(page.data.hrProfileRows.length, 50);
  patches.length = 0;
  input('示例999');
  assert.equal(patches.length, 1);
  assert.ok(!('hrProfileFilterOptions' in patches[0]));
  assert.equal(page.data.hrProfileFilters.keyword, '示例999');
  assert.deepEqual(page.data.hrProfileRows.map(row => row.id), ['999']);
  page.selectAllFilteredHrMembers();
  assert.deepEqual(page.data.selectedHrMemberIds, ['999']);
  input('示例998');
  assert.deepEqual(page.data.selectedHrMemberIds, []);
  assert.equal(page.data.hrCanSelectAll, false);
  input('没有匹配');
  assert.equal(page.data.hrProfileResultCount, 0);
  assert.equal(page.data.hrProfileHasMore, false);
  input('  STUDENT999 ');
  assert.equal(page.data.hrProfileResultCount, 1);
  page.onHrProfileSearchFieldChange({ detail: { value: '1' } });
  assert.equal(page.data.hrProfileResultCount, 0);
  page.onHrProfileSearchFieldChange({ detail: { value: '2' } });
  assert.equal(page.data.hrProfileResultCount, 1);
  input('');
  assert.equal(page.data.hrProfileResultCount, 1000);
  assert.equal(page.data.hrProfileRows.length, 50);
  page.data.hrInfoMode = 'policy'; input('旧事件');
  page.data.hrInfoMode = 'profiles'; page.data.activeTab = 'departments'; input('旧事件');
  page.data.activeTab = 'hrInfo'; page.data.hasPermission = false; input('旧事件');
  page.data.hasPermission = true; page._pageVisible = false; input('旧事件');
  assert.equal(page.data.hrProfileFilters.keyword, '');
  assert.equal(page.data.hrProfileResultCount, 1000);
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
