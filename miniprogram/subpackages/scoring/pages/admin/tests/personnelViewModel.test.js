const assert = require('node:assert/strict');
const test = require('node:test');
const viewModel = require('../modules/personnelViewModel');

test('岗位显示名称只由身份类别、部门和职能组生成', () => {
  assert.equal(viewModel.buildAssignmentLabel({
    title: 'legacy-assignment-title',
    identityCategoryName: '部门负责人',
    department: '权益部',
    workGroup: '调研组'
  }), '部门负责人 · 权益部 · 调研组');
  assert.equal(viewModel.buildAssignmentLabel({ identity: '主席团成员', department: '主席团' }), '主席团成员 · 主席团');
});

test('岗位视图规范化身份类别并保留无岗位成员', () => {
  const organizations = viewModel.normalizeAssignments([{
    organizationId: 'org-1',
    assignments: [{ identityId: 'identity-1', identity: '部门负责人', department: '办公室' }]
  }, {
    organizationId: 'org-2',
    assignments: []
  }], '暂未设置岗位');
  assert.equal(organizations[0].assignments[0].identityCategoryId, 'identity-1');
  assert.equal(organizations[0].assignments[0].assignmentLabel, '部门负责人 · 办公室');
  assert.equal(organizations[1].hasAssignments, false);
});

test('岗位卡只展示独立事实和额外角色，保留组名内部间隔号及历史状态', () => {
  const row = { identity: '成员', department: '甲部', workGroup: '甲部 · 研究·协调组',
    historical: true, configurationStatus: 'pending', assignmentLabel: '成员 · 甲部 · 研究·协调组' };
  const assignments = [row, { ...row, assignmentLabel: '虚拟成员 · ' + row.assignmentLabel + ' · 联络员' },
    { ...row, roleName: '联系人' }, { assignmentLabel: '联络员' }];
  const [organization] = viewModel.normalizeAssignments([{ assignments }], '', false, '虚拟成员');
  assert.deepEqual(organization.assignments.map(item => item.extraRole), ['', '联络员', '联系人', '联络员']);
  const first = organization.assignments[0];
  assert.equal(first.displayWorkGroup, '研究·协调组');
  assert.equal(first.workGroup, row.workGroup);
  assert.equal(first.assignmentLabel, row.assignmentLabel);
  assert.equal(first.historical, true);
  assert.equal(first.configurationStatus, 'pending');
  const content = require('node:fs').readFileSync(require('node:path').resolve(__dirname, '../adminWorkbenchContent.wxml'), 'utf8');
  assert.doesNotMatch(content, /assignmentItem\.assignmentLabel/);
  for (const key of ['extraRole','identityCategoryName','department','displayWorkGroup','historical','configurationStatus']) {
    assert.ok(content.includes('assignmentItem.' + key));
  }
});

test('资料审核对照保留空值变化且不混入未提交字段', () => {
  const rows = viewModel.buildProfileComparisonRows([
    { id: 'phone', label: '手机号' },
    { id: 'email', label: '邮箱' }
  ], { phone: '13800000000', email: 'old@example.com' }, { phone: '', email: 'new@example.com' }, '未填写');
  assert.deepEqual(rows, [{
    id: 'phone', label: '手机号', effectiveValue: '13800000000', pendingValue: '未填写', changed: true
  }, {
    id: 'email', label: '邮箱', effectiveValue: 'old@example.com', pendingValue: 'new@example.com', changed: true
  }]);
});

test('姓名或学号任一变化都进入全局纠错流程', () => {
  const current = { name: '甲', studentId: '20260001' };
  assert.equal(viewModel.hasBasicIdentityChange(current, { _name: '甲', _studentId: '20260001' }), false);
  assert.equal(viewModel.hasBasicIdentityChange(current, { _name: '乙', _studentId: '20260001' }), true);
  assert.equal(viewModel.hasBasicIdentityChange(current, { _name: '甲', _studentId: '20260002' }), true);
});
