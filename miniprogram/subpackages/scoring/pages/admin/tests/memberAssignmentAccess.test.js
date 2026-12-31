'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const fs = require('node:fs');
const vm = require('node:vm');
const viewModel = require('../modules/personnelViewModel');
const template = fs.readFileSync(path.resolve(__dirname, '../adminWorkbenchContent.wxml'), 'utf8');
const source = fs.readFileSync(path.resolve(__dirname, '../modules/hrInfoBehavior.js'), 'utf8');
const relation = require('../../../../../locales/zh-CN/identityNatureRelations');
const labels = require('../../../../../locales/zh-CN/generated/subpackages/scoring/pages/admin/admin');
global.wx = { getStorageSync: () => '' };
const orgSession = require('../../../../../utils/orgSession');

function fixture() {
  const issues = [], calls = [], messages = [];
  const sandbox = { module: {}, Behavior: definition => definition, require(name) {
    if (name.endsWith('/personnelViewModel')) return viewModel;
    if (name.endsWith('/workGroupScope')) return require('../../../../../utils/workGroupScope');
    if (name.endsWith('/scoringExtension')) return require('../../../../../locales/zh-CN/scoringExtension');
    if (name.endsWith('/actionFeedback')) return key => issues.push(key);
    if (name.endsWith('/orgSession')) return orgSession;
    if (name.endsWith('/appToast')) return { showToast() {}, showModal(message) { messages.push(message); } };
    if (name.endsWith('/operationEvents') || name.includes('/locales/')) return require(path.resolve(__dirname, '../modules', name));
    return {};
  } };
  vm.runInNewContext(source, sandbox);
  const group = id => ({ id: 'g' + id, departmentId: id, name: '项目组' });
  const organization = {
    organizationId: 'org', hrId: 'member', canEditAssignments: true, canAddAssignment: false,
    dictionaries: {
      departments: [{ id: 'a', name: '甲部' }, { id: 'b', name: '乙部' }],
      assignmentNatures: [{ id: 'staff', name: '常设' }],
      identities: [{ id: 'first', name: '成员', natureIds: ['staff'] }, { id: 'second', name: '负责人', natureIds: ['staff'] }],
      workGroups: [group('a'), group('b')]
    },
    assignments: [
      { id: 'read', canEdit: false, canDelete: false },
      { id: 'edit', canEdit: true, canDelete: false, departmentId: 'a', workGroupId: 'ga', workGroup: '项目组',
        assignmentKind: 'staff', identityCategoryId: 'second', identityCategoryName: '负责人', writableFields: ['workGroupId'] },
      { id: 'delete', canEdit: false, canDelete: true }
    ]
  };
  const page = {
    ...sandbox.module.exports.methods,
    data: { detailHrId: 'member', showHrPersonDetail: true, authorizationEnforced: true, localeCopy: {} },
    setData(patch) {
      for (const [key,value] of Object.entries(patch)) {
        if (key.startsWith('membershipAssignmentForm.')) this.data.membershipAssignmentForm[key.split('.')[1]] = value;
        else this.data[key] = value;
      }
    },
    setLoading() {}, loadHrProfileAdminData() {},
    async callCloud(action, payload) {
      calls.push({ action, payload: JSON.parse(JSON.stringify(payload)) });
      if (action === 'saveMembershipAssignment') Object.assign(organization.assignments[1], payload);
      return { status: 'success', organizations: [organization] };
    }
  };
  page.data.personIdentityOrganizations = viewModel.normalizeAssignments([organization], '', true);
  return { page, issues, calls, messages, organization: page.data.personIdentityOrganizations[0] };
}
const pick = (page, value) => ({
  currentTarget: { dataset: { assignmentSession: page.data.assignmentPickerSession } }, detail: { value }
});
const event = (index,id) => ({ currentTarget: { dataset: { orgIndex: 0, assignmentIndex: index, organizationId: 'org', id } } });

test('同一详情连续读取任职时仅接收最新一次，组织切换后不再更新', async () => {
  const { page, organization } = fixture();
  const pending = [];
  page.callCloud = () => new Promise(resolve => pending.push(name => resolve({
    status: 'success', organizations: [{ ...organization, organizationName: name }]
  })));
  const old = page.loadPersonIdentities();
  const recent = page.loadPersonIdentities();
  pending[1]('当前');
  await recent;
  pending[0]('之前');
  await old;
  assert.equal(page.data.personIdentityOrganizations[0].organizationName, '当前');
  const next = page.loadPersonIdentities();
  orgSession.invalidateRequests(page);
  pending[2]('过期');
  await next;
  assert.equal(page.data.personIdentityOrganizations[0].organizationName, '当前');
});

test('新增任职缺性质、部门、身份或暂无适用身份时明确提示，修正后按当前标识保存', async () => {
  const { page, organization, messages, calls } = fixture();
  organization.canAddAssignment = true;
  organization.dictionaries.assignmentNatures.push({ id: 'empty', name: '临时' });
  page.startCreateMembershipAssignment(event(0));
  const reject = async text => {
    await page.saveMembershipAssignment();
    assert.equal(calls.length, 0);
    assert.equal(messages.length, 1);
    const message = messages.pop();
    assert.equal(message.content, text);
    assert.equal(message.showCancel, false);
  };
  await reject(relation.chooseNatureFirst);
  page.onMembershipAssignmentKindChange(pick(page, 1));
  assert.equal(page.data.membershipAssignmentForm.identityNotice, relation.noMatchingIdentity);
  await reject(relation.noMatchingIdentity);
  page.onMembershipAssignmentKindChange(pick(page, 0));
  page.onMembershipAssignmentIdentityChange(pick(page, 0));
  await reject(labels.copy_eada426deb);
  page.onMembershipAssignmentDepartmentChange(pick(page, 1));
  page.onMembershipAssignmentWorkGroupChange(pick(page, 1));
  page.onMembershipAssignmentKindChange(pick(page, 1));
  page.onMembershipAssignmentKindChange(pick(page, 0));
  await reject(labels.copy_d1856227b6);
  page.onMembershipAssignmentIdentityChange(pick(page, 1));
  assert.equal(page.data.membershipAssignmentForm.identityNotice, '');
  const identities = organization.dictionaries.identities;
  delete organization.dictionaries.identities;
  await reject(relation.loadFailed);
  organization.dictionaries.identities = identities;
  await page.saveMembershipAssignment();
  assert.equal(calls[0].payload.identityId, 'second');
  assert.equal(calls[0].payload.workGroupId, 'gb');
});

test('编辑任职切换工作性质时及时提示原身份不适用，重选后清除，取消不改原任职', async () => {
  const { page, organization, calls } = fixture();
  organization.assignments[1].writableFields = ['*'];
  organization.dictionaries.assignmentNatures.push({ id: 'temp', name: '临时' });
  organization.dictionaries.identities.push({ id: 'other', name: '新身份', natureIds: ['temp'] });
  page.editMembershipAssignment(event(1));
  page.onMembershipAssignmentKindChange(pick(page, 1));
  assert.equal(page.data.membershipAssignmentForm.identityId, '');
  assert.equal(page.data.membershipAssignmentForm.identityNotice, relation.incompatible);
  page.onMembershipAssignmentIdentityChange(pick(page, 0));
  assert.equal(page.data.membershipAssignmentForm.identityId, 'other');
  assert.equal(page.data.membershipAssignmentForm.identityNotice, '');
  page.cancelMembershipAssignmentEdit();
  page.editMembershipAssignment(event(1));
  assert.equal(page.data.membershipAssignmentForm.identityId, 'second');
  assert.equal(page.data.membershipAssignmentForm.workGroupId, 'ga');
  assert.equal(calls.length, 0);
});

test('任职的四个选择框保持禁用状态与灰蓝外观同步，身份提示在新增性质表单外显示', () => {
  const rows = template.split('\n');
  for (const kind of ['Kind', 'Department', 'Identity', 'WorkGroup']) {
    const index = rows.findIndex(row => row.includes('bindchange="onMembershipAssignment' + kind + 'Change"'));
    const disabled = rows[index].split('disabled="{{')[1].split('}}"')[0];
    assert.ok(rows[index + 1].includes("{{" + disabled + " ? 'assignment-readonly' : ''}}"));
  }
  assert.ok(template.includes('class="field-hint">{{membershipAssignmentForm.identityNotice}}</view>'));
});

test('同一成员三岗各自决定新增、编辑和删除按钮，旧目录只在未强制细权时沿用组织权限', () => {
  const { organization } = fixture();
  assert.equal(organization.canAddAssignment, false);
  assert.deepEqual(organization.assignments.map(item => [item.canEdit,item.canDelete]), [[false,false],[true,false],[false,true]]);
  const old = [{ canEditAssignments: true, assignments: [{ id: 'legacy' }] }];
  for (const enforced of [true,false]) {
    const row = viewModel.normalizeAssignments(old, '', enforced)[0];
    assert.deepEqual([row.canAddAssignment,row.assignments[0].canEdit,row.assignments[0].canDelete], Array(3).fill(!enforced));
  }
  assert.ok(template.includes('orgItem.canAddAssignment && !membershipAssignmentFormVisible'));
  for (const field of ['canEdit','canDelete']) assert.ok(template.includes('wx:if="{{assignmentItem.' + field + '}}"'));
  for (const field of ['nature','department','identity','workGroup']) assert.ok(template.includes('!membershipAssignmentForm.writable.' + field));
});

test('只读岗位、未授予新增和删除的岗位不打开操作，删除确认前撤权不发请求', async () => {
  const { page, calls, issues, organization } = fixture();
  page.startCreateMembershipAssignment(event(0));
  page.editMembershipAssignment(event(0));
  page.deleteMembershipAssignment(event(1,'edit'));
  assert.ok(!page.data.membershipAssignmentFormVisible && !page.data.identityActionConfirmVisible);
  page.deleteMembershipAssignment(event(2,'delete'));
  assert.ok(page.data.identityActionConfirmVisible);
  organization.assignments[2].canDelete = false;
  await page.confirmIdentityAction();
  assert.ok(!page.data.identityActionConfirmVisible);
  assert.equal(calls.length,0);
  assert.deepEqual(issues,Array(4).fill('changed'));
});

test('只允许改职能组时，不能靠切部门清空原组，保存时重新核对权限', async () => {
  const { page, calls, issues, organization } = fixture();
  page.editMembershipAssignment(event(1));
  assert.equal(page.data.assignmentIdentityIndex,1);
  page.onMembershipAssignmentDepartmentChange(pick(page, 1));
  assert.equal(page.data.membershipAssignmentForm.departmentId,'a');
  assert.equal(page.data.membershipAssignmentForm.workGroupId,'ga');
  page.onMembershipAssignmentWorkGroupChange(pick(page, 0));
  assert.equal(page.data.membershipAssignmentForm.workGroupId,'');
  organization.assignments[1].writableFields = ['departmentId'];
  await page.saveMembershipAssignment();
  assert.equal(calls.length,0);
  assert.deepEqual(issues,['forbidden','forbidden']);
});

test('同名职能组按所在部门选择，保存后从成员岗位列表回读', async () => {
  const { page, calls, organization } = fixture();
  organization.assignments[1].writableFields = ['departmentId','workGroupId'];
  organization.dictionaries.workGroups[0].name = '甲部 · 项目组';
  organization.dictionaries.workGroups[1].name = '乙部 · 项目组';
  page.editMembershipAssignment(event(1));
  assert.equal(page.data.assignmentWorkGroupOptions[1].name, '项目组');
  assert.equal(page.data.membershipAssignmentForm.workGroup, '项目组');
  page.onMembershipAssignmentDepartmentChange(pick(page, 1));
  assert.equal(page.data.membershipAssignmentForm.workGroupId,'');
  assert.deepEqual(Array.from(page.data.assignmentWorkGroupOptions, row=>row.id),['','gb']);
  page.onMembershipAssignmentWorkGroupChange(pick(page, 1));
  assert.equal(page.data.membershipAssignmentForm.workGroup, '项目组');
  assert.equal(organization.dictionaries.workGroups[1].name, '乙部 · 项目组');
  await page.saveMembershipAssignment();
  assert.deepEqual(calls, [
    { action: 'saveMembershipAssignment', payload: { id: 'edit', hrId: 'member', organizationId: 'org',
      assignmentKind: 'staff', departmentId: 'b', identityId: 'second', workGroupId: 'gb' } },
    { action: 'listPersonIdentities', payload: { hrId: 'member' } }
  ]);
  assert.equal(page.data.personIdentityOrganizations[0].assignments[1].workGroupId,'gb');
});

test('已调到其他部门的组不能沿用，取消重开保留岗位，明确选不设置再提交', async () => {
  const { page, calls, issues, organization } = fixture();
  organization.dictionaries.workGroups[0].departmentId = 'b';
  organization.assignments[1].writableFields = ['departmentId', 'workGroupId'];
  page.editMembershipAssignment(event(1));
  assert.ok(page.data.membershipAssignmentForm.workGroupNotice);
  assert.deepEqual(Array.from(page.data.assignmentWorkGroupOptions, row => row.id), ['']);
  await page.saveMembershipAssignment();
  assert.deepEqual(issues, ['changed']);
  assert.equal(calls.length, 0);
  page.onMembershipAssignmentDepartmentChange(pick(page, 1));
  assert.equal(page.data.membershipAssignmentForm.workGroupId, '');
  assert.equal(page.data.membershipAssignmentForm.workGroupNotice, '');
  page.cancelMembershipAssignmentEdit();
  page.editMembershipAssignment(event(1));
  assert.equal(page.data.membershipAssignmentForm.workGroupId, 'ga');
  assert.ok(page.data.membershipAssignmentForm.workGroupNotice);
  page.onMembershipAssignmentWorkGroupChange(pick(page, 0));
  assert.equal(page.data.membershipAssignmentForm.workGroupNotice, '');
  await page.saveMembershipAssignment();
  assert.equal(calls.length, 2);
  assert.deepEqual(calls[0].payload, { id: 'edit', hrId: 'member', organizationId: 'org',
    assignmentKind: 'staff', departmentId: 'a', identityId: 'second', workGroupId: '' });
  assert.equal(page.data.personIdentityOrganizations[0].assignments[1].workGroupId, '');
});

test('未列入可选字典不表示原组已经迁走，原组只读时部门也不能修改', () => {
  const { page, organization } = fixture();
  organization.dictionaries.workGroups = [];
  organization.assignments[1].writableFields = ['departmentId'];
  page.editMembershipAssignment(event(1));
  assert.equal(page.data.membershipAssignmentForm.workGroupNotice, '');
  assert.equal(page.data.membershipAssignmentForm.workGroupId, 'ga');
  assert.ok(template.includes('!!membershipAssignmentForm.workGroupId && !membershipAssignmentForm.writable.workGroup'));
  assert.ok(template.includes('loadingMap.saveMembershipAssignment || !!membershipAssignmentForm.workGroupNotice'));
  page.cancelMembershipAssignmentEdit();
  organization.assignments[1].writableFields = ['*'];
  organization.assignments[1].workGroup = '';
  page.editMembershipAssignment(event(1));
  page.onMembershipAssignmentDepartmentChange(pick(page, 0));
  assert.equal(page.data.membershipAssignmentForm.workGroupId, 'ga');
  assert.equal(page.data.membershipAssignmentForm.workGroup,
    require('../../../../../locales/zh-CN/scoringExtension').visibilityGroups.unavailableOption);
});

test('切换岗位或部门后忽略旧选择器的序号，只有明确选择不设置才清空原组', async () => {
  const { page, organization, calls } = fixture();
  organization.assignments[1].writableFields = ['departmentId', 'workGroupId'];
  organization.assignments[2] = { ...organization.assignments[1], id: 'other', departmentId: 'b', workGroupId: 'gb' };
  organization.dictionaries.workGroups.push({ id: 'gb2', name: 'B2', departmentId: 'b' });
  page.editMembershipAssignment(event(2));
  const staleGroup = pick(page, 2);
  const staleDepartment = pick(page, 1);
  page.editMembershipAssignment(event(1));
  page.onMembershipAssignmentWorkGroupChange(staleGroup);
  page.onMembershipAssignmentDepartmentChange(staleDepartment);
  assert.equal(page.data.membershipAssignmentForm.departmentId, 'a');
  assert.equal(page.data.membershipAssignmentForm.workGroupId, 'ga');
  page.onMembershipAssignmentWorkGroupChange(pick(page, 99));
  page.onMembershipAssignmentWorkGroupChange(pick(page, ''));
  assert.equal(page.data.membershipAssignmentForm.workGroupId, 'ga');
  const staleSameIndex = pick(page, 1);
  page.onMembershipAssignmentDepartmentChange(pick(page, '1'));
  page.onMembershipAssignmentWorkGroupChange(staleSameIndex);
  assert.equal(page.data.membershipAssignmentForm.workGroupId, '');
  page.onMembershipAssignmentWorkGroupChange(pick(page, '2'));
  await page.saveMembershipAssignment();
  assert.deepEqual(calls[0].payload, { id: 'edit', hrId: 'member', organizationId: 'org',
    assignmentKind: 'staff', departmentId: 'b', identityId: 'second', workGroupId: 'gb2' });
  assert.equal(page.data.personIdentityOrganizations[0].assignments[1].workGroupId, 'gb2');
  assert.ok(template.includes('data-assignment-session="{{assignmentPickerSession}}" range="{{assignmentDepartmentOptions}}"'));
  assert.ok(template.includes('data-assignment-session="{{assignmentPickerSession}}" range="{{assignmentWorkGroupOptions}}"'));
});

test('保存第一岗时切到第二岗，迟到的成功不关闭第二岗，目录按当前草稿重排', async () => {
  const {page,organization,calls} = fixture();
  organization.assignments[1].writableFields = ['*'];
  organization.assignments[2] = { ...organization.assignments[1], id:'two', departmentId:'b', workGroupId:'gb' };
  page.setLoading = (key,value) => { page.data.loadingMap = { [key]: value }; };
  const original = page.callCloud.bind(page);
  let finish;
  let sent = 0;
  page.callCloud = async (action,payload) => {
    if (action === 'saveMembershipAssignment') {
      sent++;
      await new Promise(resolve => { if (sent === 1) finish = resolve; else resolve(); });
    }
    if (action === 'listPersonIdentities') {
      const next = structuredClone(organization);
      next.dictionaries.workGroups.unshift({id:'new',name:'新组',departmentId:'a'});
      return {status:'success',organizations:[next]};
    }
    return original(action,payload);
  };
  page.editMembershipAssignment(event(1));
  page.onMembershipAssignmentDepartmentChange(pick(page,1));
  page.onMembershipAssignmentWorkGroupChange(pick(page,1));
  const pending = page.saveMembershipAssignment();
  page.editMembershipAssignment(event(2));
  page.onMembershipAssignmentDepartmentChange(pick(page,0));
  page.onMembershipAssignmentWorkGroupChange(pick(page,1));
  const stale = pick(page,1);
  finish();
  await pending;
  assert.equal(page.data.membershipAssignmentFormVisible,true);
  assert.equal(page.data.membershipAssignmentForm.id,'two');
  assert.equal(page.data.membershipAssignmentForm.workGroupId,'ga');
  assert.equal(page.data.assignmentWorkGroupIndex,2);
  assert.deepEqual(Array.from(page.data.assignmentWorkGroupOptions, item => item.id),['','new','ga']);
  page.onMembershipAssignmentWorkGroupChange(stale);
  assert.equal(page.data.membershipAssignmentForm.workGroupId,'ga');
  assert.equal(calls[0].payload.workGroupId,'gb');
  assert.equal(calls[0].payload.id,'edit');
  assert.equal(sent,1);
  await page.saveMembershipAssignment();
  assert.deepEqual(calls[1].payload,{id:'two',assignmentKind:'staff',departmentId:'a',identityId:'second',workGroupId:'ga',hrId:'member',organizationId:'org'});
});

test('重读后只列当前部门的新候选，明确移组时要求核对，目录缺项时保留岗位原值', async () => {
  const {page,organization,issues} = fixture();
  const groups = () => Array.from(page.data.assignmentWorkGroupOptions,item=>item.id);
  organization.assignments[1].writableFields = ['*'];
  page.editMembershipAssignment(event(1));
  const next = structuredClone(organization);
  page.callCloud = async action => {
    assert.equal(action,'listPersonIdentities');
    return {status:'success',organizations:[next]};
  };
  next.dictionaries.workGroups = [{id:'ga',departmentId:'b',name:'项目组'},{id:'replacement',departmentId:'a',name:'项目组'}];
  await page.loadPersonIdentities();
  assert.deepEqual(groups(),['','replacement']);
  assert.ok(page.data.membershipAssignmentForm.workGroupNotice);
  await page.saveMembershipAssignment();
  assert.deepEqual(issues,['changed']);
  next.dictionaries.workGroups = [];
  next.dictionaries.departments = [];
  await page.loadPersonIdentities();
  assert.deepEqual(groups(),['']);
  assert.equal(page.data.membershipAssignmentForm.workGroupId,'ga');
  assert.equal(page.data.membershipAssignmentForm.workGroup,'项目组');
  assert.equal(page.data.membershipAssignmentForm.workGroupNotice,'');
  page.onMembershipAssignmentWorkGroupChange(pick(page,'0'));
  assert.equal(page.data.membershipAssignmentForm.workGroupId,'');
});

test('新增与换岗共用四个有效选择，关闭重开后旧身份及性质不能写入', async () => {
  const {page,organization,calls} = fixture();
  organization.canAddAssignment = true;
  organization.assignments[1].writableFields = ['*'];
  organization.dictionaries.assignmentNatures.push({id:'temp',name:'临时'});
  organization.dictionaries.identities.push({id:'third',name:'另一身份',natureIds:['temp']});
  page.editMembershipAssignment(event(1));
  const oldKind = pick(page,1);
  const oldIdentity = pick(page,0);
  page.cancelMembershipAssignmentEdit();
  page.startCreateMembershipAssignment(event(0));
  assert.equal(page.data.assignmentWorkGroupOptions.length,0);
  page.onMembershipAssignmentKindChange(pick(page,'0'));
  page.onMembershipAssignmentIdentityChange(pick(page,'1'));
  page.onMembershipAssignmentDepartmentChange(pick(page,'1'));
  page.onMembershipAssignmentWorkGroupChange(pick(page,'1'));
  page.onMembershipAssignmentIdentityChange(oldIdentity);
  page.onMembershipAssignmentKindChange(oldKind);
  page.onMembershipAssignmentIdentityChange(pick(page,99));
  assert.equal(page.data.membershipAssignmentForm.identityId,'second');
  assert.equal(page.data.membershipAssignmentForm.assignmentKind,'staff');
  await page.saveMembershipAssignment();
  assert.deepEqual(calls[0].payload,{id:'',assignmentKind:'staff',departmentId:'b',identityId:'second',workGroupId:'gb',hrId:'member',organizationId:'org'});
  for (const kind of ['Kind','Department','Identity']) {
    assert.ok(template.includes('data-assignment-session="{{assignmentPickerSession}}" range="{{assignment'+kind+'Options}}" disabled="{{!assignment'+kind+'Options[0]'));
  }
});
