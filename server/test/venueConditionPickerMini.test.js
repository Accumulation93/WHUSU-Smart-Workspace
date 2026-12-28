'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { createRequire } = require('node:module');
const loadPage = require('../../scripts/lib/loadVenueManagementPage');
const localRequire = createRequire(path.resolve(__dirname, '../../miniprogram/subpackages/venue/pages/venueManage/venueManagementBehavior.js'));
const alerts = require('../../miniprogram/utils/appToast');
const copy = require('../../shared/locales/zh-CN/scoringExtension');
const { normalizeRule } = require('../src/modules/venue/utils/approvalFlowValidation');

function fixture(callFunction, session) {
  const dialogs = [];
  const notices = [];
  const page = loadPage({
    wx: { nextTick(callback) { callback(); }, showModal(options) { dialogs.push(options); notices.push(options.content); } }, console, setTimeout(callback) { callback(); }, clearTimeout() {},
    require(name) {
      if (name.endsWith('/actionFeedback')) return message => notices.push(message);
      if (name.endsWith('/utils/api')) return { callFunction, getErrorText: localRequire(name).getErrorText,
        showShortToast(text) { notices.push(text); } };
      if (name.endsWith('/orgSession')) return session || { beginRequest: () => ({}), isRequestCurrent: () => true };
      if (name.endsWith('/workGroupScope') || name.endsWith('/personnelPickerModel')) return localRequire(name);
      return {};
    }
  });
  page.setData = function(patch, callback) {
    for (const [key, value] of Object.entries(patch)) {
      const parts = key.split('.');
      const last = parts.pop();
      parts.reduce((source, part) => source[part], this.data)[last] = value;
    }
    if (callback) callback();
  };
  const departments = [{ id: 'd1', name: 'One' }, { id: 'd2', name: 'Two' }, { id: 'd3', name: 'Empty' }];
  const workGroups = [{ id: 'g1', name: 'Group', departmentId: 'd1' }, { id: 'g2', name: 'Group', departmentId: 'd2' }];
  page.setData({
    ruleEditorVisible: true, allDepartments: departments, allWorkGroups: workGroups, allNatures: [{id: 'staff', name: 'Staff'}],
    bookingRuleReferences: { departments, workGroups, identities: [] },
    ruleEditorType: 'booking',
    ruleForm: { ruleType: 'flow', _editingStepIdx: -1, _editingStepRules: [], _editingConditionIdx: -1, _editingCondition: {
      natureIds:['staff'], deptScope: 'specific', deptIds: [], wgScope: 'specific', wgIds: [], identScope: 'all'
    } }
  });
  return { page, notices, dialogs, current: () => page.data.ruleForm._editingCondition,
    open: target => page.openCondMultiPicker({currentTarget: {dataset: {target}}}),
    confirm: ids => page.confirmCondMultiPicker({detail: {ids}}) };
}

test('场地初次挂载时已提供页头默认配色', () => {
  const {page} = fixture();
  assert.equal(page.data.heroTone, 'blue');
});

test('场地流程按外层部门限制组，按组编号保留交集，逐部门复核，确认保存与重开一致', async () => {
  const { page, notices, current, open, confirm } = fixture();
  open('wg'); assert.equal(page.data.condMultiPickerVisible, false); assert.ok(notices.pop());
  open('dept'); confirm(['d1', 'd2', 'd3']);
  open('wg');
  assert.equal(page.data.condMultiPickerDeptTabs.length, 0);
  const filter = page.data.condMultiPickerFilters[0];
  assert.equal(filter.defaultId, undefined);
  assert.equal(filter.showCounts, true);
  assert.deepEqual(Array.from(filter.options, item => item.id), ['d1', 'd2', 'd3']);
  assert.deepEqual(Array.from(page.data.condMultiPickerItems, item => item.deptId), ['d1', 'd2']);
  assert.deepEqual(Array.from(page.data.condMultiPickerItems, item => [item.id, item.name, item.departmentName]),
    [['g1', 'Group', 'One'], ['g2', 'Group', 'Two']]);
  confirm(['g2']); assert.ok(notices.pop().includes('One'));
  assert.equal(page.data.condMultiPickerVisible, true);
  confirm(['g1', 'g2', 'g2']);
  assert.equal(current()._natureValue, 'Staff');
  assert.deepEqual(Array.from(current()._workGroupRows, group => [group.name, group.departmentName]),
    [['Group', 'One'], ['Group', 'Two']]);
  open('dept'); page.closeCondMultiPicker();
  assert.deepEqual(Array.from(current().wgIds), ['g1', 'g2']);
  open('dept'); confirm(['d2']);
  assert.deepEqual(Array.from(current().wgIds), ['g2']);
  open('wg');
  assert.equal(page.data.condMultiPickerFilters[0].defaultId, 'd2');
  assert.deepEqual(Array.from(page.data.condMultiPickerValues), ['g2']);
  assert.deepEqual(Array.from(page.data.condMultiPickerItems, item => item.id), ['g2']);
  confirm(['g1']); assert.equal(notices.pop(), copy.participantScope.unavailable);
  confirm(['g2']);
  await page.saveRuleFlowCondition();
  const saved = normalizeRule(page.data.ruleForm._editingStepRules[0]);
  assert.equal(saved.specificDepartmentId, 'd2'); assert.equal(saved.specificWorkGroupId, 'g2');
  page._revealRuleEditorPart = () => {};
  page.editRuleFlowCondition({ currentTarget: { dataset: { idx: 0 } } });
  assert.deepEqual(Array.from(current().wgIds), ['g2']);
  assert.equal(current()._natureValue, 'Staff');
  assert.deepEqual(Array.from(current()._workGroupRows, group => [group.name, group.departmentName]), [['Group', 'Two']]);
});

test('场地流程摘要保留失效部门的位置，缺失上级部门的组不冒充正常选项', () => {
  const { page, current } = fixture();
  page.data.allDepartments = [{ id: 'd1', name: 'One' }];
  const condition = page._decorateEditingCondition({ ...current(), deptIds: ['d1', 'd2'], wgIds: ['g1', 'g2'] });
  assert.equal(condition._departmentValue, 'One、' + copy.visibilityGroups.unavailableOption);
  assert.equal(condition._deptNames, condition._departmentValue);
  assert.deepEqual(Array.from(condition._workGroupRows, row => [row.id, row.name, row.departmentName]),
    [['g1', 'Group', 'One'], ['g2', copy.visibilityGroups.unavailableOption, '']]);
});

test('场地旧组缺失、坏事件与取消不改原值，清空后保持指定且不得保存', async () => {
  const { page, notices, current, open, confirm } = fixture();
  Object.assign(current(), {deptIds:['d1'], wgIds:['old']});
  open('wg');
  assert.equal(page.data.condMultiPickerItems.find(item => item.id === 'old').removeOnly, true);
  page.confirmCondMultiPicker({}); assert.equal(notices.pop(), 'changed');
  confirm(['old']); assert.equal(notices.pop(), copy.participantScope.unavailable);
  page.closeCondMultiPicker(); assert.deepEqual(current().wgIds, ['old']);
  open('wg'); confirm([]);
  await page.saveRuleFlowCondition(); assert.ok(notices.pop());
  assert.equal(current().wgScope, 'specific');
  open('wg'); confirm(['g1']);
  page.onCondFieldClear({currentTarget:{dataset:{field:'dept'}}});
  assert.equal(current().deptIds.length + current().wgIds.length, 0);
  assert.equal(current().deptScope, 'specific');
  await page.saveRuleFlowCondition(); assert.equal(page.data.ruleForm._editingStepRules.length, 0);
});

test('预约规则单选改部门时，合法组不丢，冲突组确认才清空，迟到确认不覆盖后续状态', async t => {
  const { page } = fixture();
  const form = page.data.ruleForm;
  Object.assign(form, {scopeDepartmentId: 'd1', scopeWorkGroupId: 'g1'});
  page.refreshBookingRuleReferences();
  let finish;
  t.mock.method(alerts, 'showModal', () => new Promise(resolve => { finish = resolve; }));
  const select = value => page.onBookingReferenceChange({currentTarget: {dataset: {kind:'department'}}, detail:{value}});
  select(0); assert.equal(form.scopeDepartmentId, ''); assert.equal(form.scopeWorkGroupId, 'g1');
  select(1); assert.equal(form.scopeDepartmentId, 'd1'); assert.equal(form.scopeWorkGroupId, 'g1');
  const cancel = select(2); finish({confirm:false}); await cancel;
  assert.equal(form.scopeDepartmentId, 'd1'); assert.equal(form.scopeWorkGroupId, 'g1');
  const stale = select(2); page._bookingReferencesGeneration = 1; finish({confirm:true}); await stale;
  assert.equal(form.scopeDepartmentId, 'd1'); assert.equal(form.scopeWorkGroupId, 'g1');
  const confirm = select(2); finish({confirm:true}); await confirm;
  assert.equal(form.scopeDepartmentId, 'd2'); assert.equal(form.scopeWorkGroupId, '');
  assert.deepEqual(Array.from(form._groupOptions, row => row.id), ['', 'g2']);
});

test('普通预约审批按可用组目录区分短名，回显与原名搜索保留同一个编号', () => {
  const { page, confirm } = fixture();
  const label = require('../../miniprogram/locales/zh-CN/personnelPicker').groupWithDepartment('M', '');
  const refs = page.data.bookingRuleReferences;
  refs.workGroups = [
    { id: 'g1', name: 'One · M', departmentId: 'd1' }, { id: 'g2', name: 'M', departmentId: 'd1' },
    { id: 'g3', name: 'M', departmentId: 'd2' }, { id: 'g4', name: 'M', departmentId: 'old' }
  ];
  page.data.ruleEditorType = 'booking';
  const form = page.data.ruleForm;
  Object.assign(form, { ruleType: 'identity', scopeDepartmentId: '', scopeWorkGroupId: 'g2' });
  page.refreshBookingRuleReferences();
  page.openBookingGroupPicker();
  assert.deepEqual(Array.from(page.data.condMultiPickerItems, row => [row.id, row.name, row.departmentName]),
    [['g1', label, 'One'], ['g2', 'M', 'One'], ['g3', 'M', 'Two']]);
  assert.equal(page.data.condMultiPickerItems[0].originalName, 'One · M');
  assert.equal(refs.workGroups[0].name, 'One · M');
  confirm(['g1']);
  assert.equal(form.scopeWorkGroupId, 'g1');
  assert.equal(form._groupOptions[form._groupIndex].name, label);
  form.scopeDepartmentId = 'd1';
  page.refreshBookingRuleReferences();
  page.openBookingGroupPicker();
  assert.deepEqual(Array.from(page.data.condMultiPickerItems, row => row.id), ['g1', 'g2']);
  assert.deepEqual(Array.from(page.data.condMultiPickerValues), ['g1']);
});

test('普通预约审批按职能组编号单选，同名附部门，取消、清空及失效选择不误写', () => {
  const {page,notices,confirm} = fixture();
  const form = page.data.ruleForm;
  page.data.ruleEditorType = 'booking';
  Object.assign(form, {ruleType:'identity',scopeDepartmentId:'',scopeWorkGroupId:'g1'});
  page.refreshBookingRuleReferences();
  const open = () => page.openBookingGroupPicker();
  open();
  assert.deepEqual(Array.from(page.data.condMultiPickerItems, row => [row.id,row.name,row.departmentName]),
    [['g1','Group','One'],['g2','Group','Two']]);
  assert.deepEqual(Array.from(page.data.condMultiPickerFilters[0].options, row=>row.id), ['d1','d2']);
  assert.deepEqual(Array.from(page.data.condMultiPickerValues), ['g1']);
  page.closeCondMultiPicker();confirm(['g2']);
  assert.equal(form.scopeWorkGroupId,'g1');
  open();confirm(['g1','g2']);assert.ok(notices.pop());
  assert.equal(form.scopeWorkGroupId,'g1');
  confirm(['g2']);
  assert.equal(form.scopeWorkGroupId,'g2');assert.equal(form.scopeDepartmentId,'');
  assert.equal(form._groupOptions[form._groupIndex].departmentName,'Two');
  open();assert.deepEqual(Array.from(page.data.condMultiPickerValues),['g2']);
  confirm([]);assert.equal(form.scopeWorkGroupId,'');
  form.scopeDepartmentId='d1';form.scopeWorkGroupId='old';
  page.refreshBookingRuleReferences();
  open();
  assert.deepEqual(Array.from(page.data.condMultiPickerItems, row=>row.id),['g1']);
  assert.deepEqual(Array.from(page.data.condMultiPickerValues),['old']);
  confirm(['g2']);assert.ok(notices.pop());assert.equal(form.scopeWorkGroupId,'old');
  page.closeCondMultiPicker();assert.equal(form.scopeWorkGroupId,'old');
  open();confirm(['g1']);assert.equal(form.scopeWorkGroupId,'g1');
  page.data.bookingReferencesLoading=true;open();
  assert.equal(page.data.condMultiPickerVisible,false);
  page.data.bookingReferencesLoading=false;
  open();page.data.ruleEditorVisible=false;confirm([]);
  assert.equal(form.scopeWorkGroupId,'g1');
});

test('指定审批岗位按部门和职能组回显，同名换岗、清空、取消和保存重开不混用编号', async () => {
  const calls = [];
  const { page } = fixture(async request => { calls.push(request); return { status: 'success' }; });
  const options = ['One', 'Two'].map((department, index) => ({ name: 'Member', hrId: 'h', assignmentId: 'a' + index,
    department, identity: 'Reviewer', workGroup: 'Group', assignmentNatureName: 'Staff', assignmentLabel: 'Reviewer' }));
  Object.assign(page.data, { rulesVisible: true, rulesVenueId: 'v', ruleEditorType: 'booking', ruleEditId: 'r',
    bookingApproverOptions: options, ruleForm: { ruleType: 'person', approverAssignmentId: 'a0', approverHrId: 'h' } });
  const tags = () => Array.from(page.data.ruleForm._approverTags, row => row.text);
  page.refreshBookingRuleReferences();
  assert.deepEqual(tags(), ['Staff', 'One', 'Group', 'Reviewer']);
  page.openBookingApproverPicker(); page.closeBookingApproverPicker();
  assert.equal(page.data.bookingApproverValue[0].assignmentId, 'a0');
  page.openBookingApproverPicker(); page.confirmBookingApprover({ detail: { items: [] } });
  assert.deepEqual(tags(), []); assert.equal(page.data.bookingApproverValue.length, 0);
  page.openBookingApproverPicker(); page.confirmBookingApprover({ detail: { items: [options[1]] } });
  assert.deepEqual(tags(), ['Staff', 'Two', 'Group', 'Reviewer']);
  page.loadOpenRules = page.loadActivityRules = page.loadApprovalFlow = () => {};
  page.loadBookingRuleReferences = () => page.refreshBookingRuleReferences();
  page.loadBookingRules = () => {
    const saved = calls[0].data;
    page.data.bookingRules = [{ id: saved.id, rule_type: saved.ruleType, approver_assignment_id: saved.approverAssignmentId, approver_hr_id: saved.approverHrId }];
  };
  await page.saveRule();
  assert.equal(calls.length, 1); assert.equal(calls[0].name, 'saveVenueBookingRule');
  assert.equal(calls[0].data.approverAssignmentId, 'a1'); assert.equal(calls[0].data.approverHrId, 'h');
  assert.equal(Object.hasOwn(calls[0].data, '_approverTags'), false);
  page.openRuleEditor({ currentTarget: { dataset: { type: 'booking', id: 'r' } } });
  assert.deepEqual(tags(), ['Staff', 'Two', 'Group', 'Reviewer']);
  page.data.bookingApproverOptions = [options[0]]; page.refreshBookingRuleReferences();
  assert.deepEqual(tags(), []); assert.equal(page.data.bookingApproverValue.length, 0);
});

test('借用规则逐次复核当前审批岗位、部门和职能组，迟到确认与失效引用不发起保存', async () => {
  const calls = [];
  const { page, notices } = fixture(async request => { calls.push(request); return { status: 'success' }; });
  const person = { name: 'Member', assignmentId: 'a', hrId: 'h', department: 'One', workGroup: 'Group' };
  const form = { ruleType: 'person', approverAssignmentId: 'a', approverHrId: 'h', scopeDepartmentId: 'd1', scopeWorkGroupId: 'g1' };
  Object.assign(page.data, { rulesVisible: true, rulesVenueId: 'v', ruleEditorType: 'booking', ruleEditId: 'r',
    bookingApproverOptions: [person], ruleForm: form });
  page.refreshBookingRuleReferences();
  page.openBookingApproverPicker();
  page.closeBookingApproverPicker();
  page.confirmBookingApprover({ detail: { items: [] } });
  assert.equal(form.approverAssignmentId, 'a');
  page.openBookingApproverPicker();
  page.data.bookingApproverOptions = [];
  page.confirmBookingApprover({ detail: { items: [person] } });
  assert.ok(notices.pop());
  page.closeBookingApproverPicker();
  const blocked = async () => {
    await page.saveRule();
    assert.ok(notices.pop());
    assert.equal(calls.length, 0);
    assert.equal(page.data.ruleEditorVisible, true);
  };
  await blocked();
  page.data.bookingApproverOptions = [{ ...person, hrId: 'other' }];
  page.refreshBookingRuleReferences();
  assert.equal(page.data.bookingApproverValue.length, 0);
  await blocked();
  page.data.bookingApproverOptions = [person];
  form.approverAssignmentId = '';
  await blocked();
  page.openBookingApproverPicker();
  page.confirmBookingApprover({ detail: { items: [person] } });
  const refs = page.data.bookingRuleReferences;
  const original = refs.departments;
  refs.departments = [];
  await blocked();
  form.scopeDepartmentId = '';
  await blocked();
  refs.departments = original;
  form.scopeDepartmentId = 'd2';
  await blocked();
  form.scopeWorkGroupId = 'retired';
  await blocked();
  form.scopeWorkGroupId = 'g2';
  page.refreshRules = async () => {};
  await page.saveRule();
  assert.equal(calls.length, 1);
  assert.equal(calls[0].data.approverAssignmentId, 'a');
  assert.equal(calls[0].data.approverHrId, 'h');
  assert.equal(calls[0].data.scopeWorkGroupId, 'g2');
});

test('场地流程原样确认部门不移除已转组和未知组，整流保存前再次核对当前目录', async () => {
  const calls = [];
  const { page, notices, current, open, confirm } = fixture(async request => { calls.push(request); return { status: 'success' }; });
  Object.assign(page.data, { rulesVisible: true, rulesVenueId: 'v', ruleEditorType: 'booking', selectedFlowId: 'flow' });
  const form = page.data.ruleForm;
  form.ruleType = 'flow';
  Object.assign(current(), { deptIds: ['d1'], wgIds: ['g2', 'retired'] });
  open('dept'); confirm(['d1']);
  assert.deepEqual(Array.from(current().wgIds), ['g2', 'retired']);
  open('wg'); confirm(['g1']);
  await page.saveRuleFlowCondition();
  assert.equal(form._editingStepRules[0].specificWorkGroupId, 'g1');
  form._editingStepName = 'Review';
  page.saveRuleFlowStep();
  const rule = form._flowSteps[0].rules[0];
  const groups = page.data.allWorkGroups;
  const departments = page.data.allDepartments;
  const blocked = async () => {
    await page.saveRule();
    assert.ok(notices.pop());
    assert.equal(calls.length, 0);
    assert.equal(page.data.ruleEditorVisible, true);
  };
  page.data.allWorkGroups = [];
  await blocked();
  page.data.allWorkGroups = [{ ...groups[0], departmentId: 'd2' }];
  await blocked();
  page.data.allWorkGroups = groups;
  page.data.allDepartments = [];
  await blocked();
  rule.departmentScope = 'all';
  await blocked();
  page.data.allDepartments = departments;
  rule.departmentScope = 'specific';
  page.refreshRules = async () => {};
  await page.saveRule();
  assert.equal(calls.length, 1);
  assert.equal(calls[0].name, 'saveVenueApprovalWholeFlow');
  const saved = calls[0].data.steps[0].rules[0];
  assert.equal(saved.specificDepartmentId, 'd1');
  assert.equal(saved.specificWorkGroupId, 'g1');
});

test('预约审批保留原写权限，按原接口保存并重开同名职能组', async () => {
  const calls = [];
  const {page,notices,confirm} = fixture(async request => { calls.push(request); return {status:'success'}; });
  page.data.bookingRuleReferences.identities = [{id: 'i', name: 'Reviewer'}];
  Object.assign(page.data,{authorizationEnforced:true,actionCapabilities:{},rulesVisible:true,rulesVenueId:'v',ruleEditorType:'booking',
    ruleEditId:'r',ruleForm:{ruleType:'identity',approverIdentityId:'i',scopeDepartmentId:'d2',scopeWorkGroupId:'',sortOrder:2}});
  page.refreshBookingRuleReferences();
  page.openBookingGroupPicker();
  confirm(['g2']);
  await page.saveRule();assert.equal(calls.length,0);assert.equal(notices.pop(),'forbidden');
  page.data.actionCapabilities={'venue.bookingRules.update':true};
  page.loadOpenRules=page.loadActivityRules=page.loadApprovalFlow=()=>{};
  page.loadBookingRules=()=>{
    const r=calls[0].data;
    page.data.bookingRules=[{id:r.id,rule_type:r.ruleType,scope_department_id:r.scopeDepartmentId,
      scope_work_group_id:r.scopeWorkGroupId,approver_identity_id:r.approverIdentityId,sort_order:r.sortOrder}];
  };
  await page.saveRule();
  assert.equal(calls.length,1);
  assert.deepEqual(JSON.parse(JSON.stringify(calls[0])),{name:'saveVenueBookingRule',data:{id:'r',venueId:'v',
    ruleType:'identity',approverIdentityId:'i',approverHrId:'',approverAssignmentId:'',scopeDepartmentId:'d2',scopeWorkGroupId:'g2',sortOrder:2}});
  page.loadBookingRuleReferences=()=>page.refreshBookingRuleReferences();
  page.openRuleEditor({currentTarget:{dataset:{type:'booking',id:'r'}}});
  page.openBookingGroupPicker();
  assert.deepEqual(Array.from(page.data.condMultiPickerValues),['g2']);
  assert.equal(page.data.condMultiPickerFilters[0].defaultId, 'd2');
  assert.deepEqual(Array.from(page.data.condMultiPickerItems,row=>row.departmentName),['Two']);
});

function editorEvent(page, detail, extra = {}) {
  return {currentTarget: {dataset: {ruleRevision: page.data.ruleEditorRevision, ...extra}}, detail};
}

test('预约审批：目录读取或失败时暂不判断失效，重试成功后按原编号回显', async () => {
  const source = fs.readFileSync(path.resolve(__dirname,
    '../../miniprogram/subpackages/venue/pages/venueManage/venueManagementContent.wxml'), 'utf8');
  const fields = source.split('<block wx:if="{{ruleForm.ruleType !== \'flow\' && !bookingReferencesLoading && !bookingReferencesError && ruleForm._identityOptions}}">')[1];
  assert.ok(fields);
  const section = fields.split('\n            </block>')[0];
  for (const name of ['data-kind="identity"', 'openBookingApproverPicker', 'data-kind="department"', 'openBookingGroupPicker']) {
    assert.ok(section.includes(name));
  }
  const calls = [];
  const {page} = fixture(request => new Promise(resolve => calls.push({request, resolve})));
  const form = {ruleType: 'identity', approverIdentityId: 'i', scopeDepartmentId: 'd1', scopeWorkGroupId: 'g1'};
  page.data.ruleForm = form;
  const first = page.loadBookingRuleReferences();
  assert.equal(page.data.bookingReferencesLoading, true);
  calls[0].resolve({status: 'error'});
  await first;
  assert.ok(page.data.bookingReferencesError);
  await page.saveRule();
  assert.equal(calls.length, 1);
  const retry = page.loadBookingRuleReferences();
  assert.equal(page.data.bookingReferencesError, '');
  assert.equal(page.data.bookingReferencesLoading, true);
  calls[1].resolve({status: 'success', assignments: [], identities: [{id: 'i', name: 'Reviewer'}],
    departments: page.data.allDepartments, workGroups: page.data.allWorkGroups});
  await retry;
  assert.equal(page.data.bookingReferencesLoading, false);
  assert.equal(page.data.bookingReferencesError, '');
  assert.equal(form._identityOptions[form._identityIndex].id, 'i');
  assert.equal(form._departmentOptions[form._departmentIndex].id, 'd1');
  assert.equal(form._groupOptions[form._groupIndex].id, 'g1');
  assert.deepEqual(calls.map(row => row.request.name), ['getVenueRuleCandidates', 'getVenueRuleCandidates']);
});

test('预约审批：岗位和范围选择事件带当前窗口标识', () => {
  const rows = fs.readFileSync(path.resolve(__dirname,
    '../../miniprogram/subpackages/venue/pages/venueManage/venueManagementContent.wxml'), 'utf8').split('\n');
  for (const field of ['visible="{{bookingApproverPickerVisible}}"', 'visible="{{condMultiPickerVisible}}"',
    'catchtap="openBookingApproverPicker"', 'catchtap="openBookingGroupPicker"', 'bindchange="onBookingReferenceChange"']) {
    const matches = rows.filter(row => row.includes(field));
    assert.equal(matches.length, field.includes('onBookingReferenceChange') ? 2 : 1);
    for (const row of matches) assert.ok(row.includes('data-rule-revision="{{ruleEditorRevision}}"'));
  }
});

test('预约审批：人员和职能组取消再开，旧清空、取消、底层提交均不生效', async () => {
  const calls = [];
  const {page} = fixture(async request => { calls.push(request); return {status: 'success'}; });
  const form = {ruleType: 'person', approverAssignmentId: 'job', approverHrId: 'h', scopeDepartmentId: 'd1', scopeWorkGroupId: 'g1'};
  Object.assign(page.data, {rulesVenueId: 'v', ruleEditId: 'r', ruleForm: form,
    bookingApproverOptions: [{assignmentId: 'job', hrId: 'h', name: 'Member'}]});
  page.refreshBookingRuleReferences();
  page.openBookingApproverPicker();
  const oldPerson = editorEvent(page, {items: []});
  page.closeBookingApproverPicker(oldPerson);
  page.openBookingApproverPicker();
  page.confirmBookingApprover(oldPerson);
  page.closeBookingApproverPicker(oldPerson);
  assert.equal(page.data.bookingApproverPickerVisible, true);
  assert.equal(form.approverAssignmentId, 'job');
  await page.saveRule();
  assert.equal(calls.length, 0);
  page.closeBookingApproverPicker(editorEvent(page, {}));
  page.openBookingGroupPicker();
  const oldGroup = editorEvent(page, {ids: []});
  page.closeCondMultiPicker(oldGroup);
  page.openBookingGroupPicker();
  page.confirmCondMultiPicker(oldGroup);
  page.closeCondMultiPicker(oldGroup);
  assert.equal(page.data.condMultiPickerVisible, true);
  assert.equal(form.scopeWorkGroupId, 'g1');
  await page.saveRule();
  assert.equal(calls.length, 0);
  page.confirmCondMultiPicker(editorEvent(page, {ids: []}));
  assert.equal(form.scopeWorkGroupId, '');
});

test('场地流程：部门选择器的旧清空不能改动刚打开的职能组', () => {
  const {page, open, confirm, current} = fixture();
  open('dept'); confirm(['d1']);
  open('wg'); confirm(['g1']);
  open('dept');
  const stale = editorEvent(page, {ids: []});
  page.closeCondMultiPicker(stale);
  open('wg');
  page.confirmCondMultiPicker(stale);
  page.closeCondMultiPicker(stale);
  assert.equal(page.data.condMultiPickerVisible, true);
  assert.deepEqual(Array.from(current().wgIds), ['g1']);
  assert.equal(page.data.condMultiPickerFilters[0].defaultId, 'd1');
});

test('预约审批：失效下标不切换方式，缺失身份、旧身份或不完整岗位不提交，只有当前方式写入', async () => {
  const calls = [];
  const {page, notices} = fixture(async request => { calls.push(request); return {status: 'success'}; });
  const form = {ruleType: 'person', _ruleTypes: ['admin', 'direct', 'identity', 'person'],
    approverAssignmentId: 'job', approverHrId: '', approverIdentityId: '', sortOrder: 2};
  Object.assign(page.data, {rulesVenueId: 'v', ruleEditId: 'r', ruleForm: form,
    bookingApproverOptions: [{assignmentId: 'job', hrId: 'h', name: 'Member'}]});
  page.data.bookingRuleReferences.identities = [{id: 'i', name: 'Reviewer'}];
  page.refreshBookingRuleReferences();
  page.refreshRules = async () => {};
  const change = value => page.onBookingRuleTypeChange(editorEvent(page, {value}));
  const identity = value => page.onBookingReferenceChange(editorEvent(page, {value}, {kind: 'identity'}));
  const blocked = async message => {
    await page.saveRule();
    assert.equal(calls.length, 0);
    assert.equal(notices.pop(), message);
  };
  const labels = page.data.flowManagementCopy;
  await blocked(labels.unavailableReference);
  form.approverHrId = 'h';
  change('2x');
  assert.equal(notices.pop(), 'changed');
  assert.equal(form.ruleType, 'person');
  const stale = editorEvent(page, {value: '1'}, {kind: 'identity'});
  change('2');
  page.onBookingReferenceChange(stale);
  assert.equal(form.approverIdentityId, '');
  await blocked(labels.chooseIdentity);
  form.approverIdentityId = 'retired';
  await blocked(labels.unavailableReference);
  identity(1);
  change('3');
  assert.equal(form.approverAssignmentId, 'job');
  identity(0);
  assert.equal(form.approverIdentityId, 'i');
  change('2');
  await page.saveRule();
  assert.deepEqual(JSON.parse(JSON.stringify(calls)), [{name: 'saveVenueBookingRule', data: {
    id: 'r', venueId: 'v', ruleType: 'identity', approverIdentityId: 'i', approverAssignmentId: '',
    approverHrId: '', scopeDepartmentId: '', scopeWorkGroupId: '', sortOrder: 2
  }}]);
});

test('场地流程保留空部门和未知组，失效部门不能打开职能组选择，原范围不自动扩大', () => {
  const { page, current, open, confirm, notices } = fixture();
  page.data.allWorkGroups.push({ id: 'orphan', name: 'Retired', departmentId: 'gone' }, { id: 'unknown', name: 'Unknown' });
  Object.assign(current(), { deptIds: ['d1', 'gone'], wgIds: ['g1', 'orphan', 'unknown'] });
  open('wg');
  assert.equal(page.data.condMultiPickerVisible, false);
  assert.equal(notices.pop(), copy.participantScope.unavailable);
  open('dept'); confirm(['d1', 'd3']);
  open('wg');
  const filter = page.data.condMultiPickerFilters[0];
  assert.equal(filter.defaultId, undefined);
  assert.deepEqual(Array.from(filter.options, item => item.id), ['d1', 'd3']);
  assert.deepEqual(Array.from(page.data.condMultiPickerItems, row => [row.id, !!row.removeOnly]),
    [['g1', false], ['orphan', true], ['unknown', true]]);
  page.closeCondMultiPicker();
  assert.deepEqual(Array.from(current().wgIds), ['g1', 'orphan', 'unknown']);
  page.onCondFieldClear({ currentTarget: { dataset: { field: 'dept' } } });
  assert.deepEqual(Array.from(current().wgIds), ['orphan', 'unknown']);
  open('dept'); confirm(['d3']);
  open('wg');
  assert.equal(page.data.condMultiPickerFilters[0].defaultId, 'd3');
  assert.ok(page.data.condMultiPickerItems.every(item => item.removeOnly));
  confirm(['g1']);
  assert.equal(notices.pop(), copy.participantScope.unavailable);
  page.closeCondMultiPicker();
  assert.deepEqual(Array.from(current().wgIds), ['orphan', 'unknown']);
});

test('场地借用规则指定无组部门，筛选预填且取消保留原值', () => {
  const { page } = fixture();
  page.data.ruleEditorType = 'booking';
  Object.assign(page.data.ruleForm, { ruleType: 'admin', scopeDepartmentId: 'd3', scopeWorkGroupId: 'g1' });
  page.refreshBookingRuleReferences();
  page.openBookingGroupPicker();
  assert.equal(page.data.condMultiPickerFilters[0].defaultId, 'd3');
  assert.deepEqual(Array.from(page.data.condMultiPickerFilters[0].options, item => item.id), ['d3']);
  assert.equal(page.data.condMultiPickerItems.length, 0);
  page.closeCondMultiPicker();
  assert.equal(page.data.ruleForm.scopeWorkGroupId, 'g1');
});

function scopedFlowFixture(readDictionary) {
  const calls = [];
  let role = 1;
  const { page, notices, open, confirm } = fixture(async request => {
    calls.push(request);
    if (request.name === 'listIdentities') return readDictionary();
    assert.equal(request.name, 'saveVenueApprovalWholeFlow');
    return { status: 'success' };
  }, { beginRequest: () => role, isRequestCurrent: (owner, request) => request === role });
  page.setData({ authorizationEnforced: true, actionCapabilities: { 'venue.approvals.create': true },
    rulesVenueId: 'room', ruleEditorVisible: false, ruleForm: {}, selectedFlowId: 'old',
    allIdentities: [], allNatures: [], allHrPersons: [] });
  page.refreshRules = async () => {};
  const event = (dataset = {}, value) => ({
    currentTarget: { dataset: { idx: 0, ruleRevision: page.data.ruleEditorRevision, ...dataset } }, detail: { value }
  });
  return { page, calls, notices, event, open, confirm, switchRole() { role++; } };
}

function flowDictionary() {
  return { status: 'success', natureOptions: [{ id: 'staff', name: 'Staff' }],
    identities: [{ id: 'i', name: 'Lead', natureIds: ['staff'] }] };
}

test('精细授权新建流程只读身份与工作性质，逐层保存并重开，旧记录缺字段仍不能编辑', async () => {
  const { page, calls, event, open, confirm } = scopedFlowFixture(flowDictionary);
  await page.loadReferenceData();
  assert.deepEqual(calls.map(call => call.name), ['listIdentities']);
  page.addApprovalFlow();
  assert.equal(page.data.ruleEditorVisible, true);
  assert.equal(page.data.selectedFlowId, '');
  assert.equal(page.data.ruleForm.isActive, true);
  assert.equal(page.data.ruleForm._editingStepIdx, null);
  assert.equal(page.data.ruleForm._editingConditionIdx, null);
  page.openAddRuleFlowStep(event());
  page.onRuleFlowSubField(event({ field: '_editingStepName' }, 'Review'));
  page.openAddRuleFlowCondition(event());
  await page.toggleFlowNature(event({ id: 'staff' }));
  page.onCondIdentScope(event({}, 2));
  open('ident');
  assert.deepEqual(Array.from(page.data.condMultiPickerItems, item => item.id), ['i']);
  confirm(['i']);
  await page.saveRuleFlowCondition(event());
  page.saveRuleFlowStep(event());
  await page.saveRule(event());
  assert.deepEqual(calls.map(call => call.name), ['listIdentities', 'saveVenueApprovalWholeFlow']);
  const payload = calls[1].data;
  assert.equal(payload.flowId, '');
  assert.equal(payload.venueId, 'room');
  const rule = payload.steps[0].rules[0];
  assert.deepEqual(Array.from(rule.natureIds), ['staff']);
  assert.equal(rule.specificIdentityId, 'i');
  const row = { id: 'saved', name: payload.flowName, allow_user_select: 0, allow_designate_first: 0, allow_designate_next: 0,
    steps: [{ name: payload.steps[0].name, rules: [{ nature_ids: rule.natureIds,
      identity_scope: rule.identityScope, specific_identity_id: rule.specificIdentityId }] }] };
  page.setData({ approvalFlows: [row], actionCapabilities: { 'venue.approvals.update': true } });
  page.addApprovalFlow();
  assert.equal(page.data.ruleEditorVisible, false);
  page.openApprovalFlowStepEditor(event({ id: 'saved' }));
  assert.equal(page.data.ruleEditorVisible, false);
  page.setData({ approvalFlows: [{ ...row, is_active: 0 }] });
  page.openApprovalFlowStepEditor(event({ id: 'saved' }));
  assert.equal(page.data.ruleForm.isActive, false);
  page.editRuleFlowStep(event());
  page.editRuleFlowCondition(event());
  assert.equal(page.data.ruleForm._editingCondition._natureValue, 'Staff');
  assert.equal(page.data.ruleForm._editingCondition._identityValue, 'Lead');
  page.cancelRuleFlowCondEdit(event());
  page.cancelRuleFlowStepEdit(event());
  await page.saveRule(event());
  assert.equal(calls[2].data.flowId, 'saved');
  assert.equal(calls[2].data.steps[0].rules[0].specificIdentityId, 'i');
});

test('切换角色后忽略旧身份字典，只读不拉取，读取失败不删条件、不保存，恢复后可继续编辑', async () => {
  let resolveRead;
  let read = () => new Promise(resolve => { resolveRead = resolve; });
  const { page, calls, event, notices, switchRole } = scopedFlowFixture(() => read());
  const stale = page.loadReferenceData();
  assert.equal(calls.length, 1);
  switchRole();
  page.setData({ actionCapabilities: { 'venue.approvals.read': true },
    allIdentities: [{ id: 'old' }], allNatures: [{ id: 'old' }], allHrPersons: [{ id: 'old' }] });
  await page.loadReferenceData();
  assert.equal(page.data.flowIdentityState, 'idle');
  assert.equal(page.data.allIdentities.length + page.data.allNatures.length + page.data.allHrPersons.length, 0);
  assert.equal(notices.length, 0);
  resolveRead(flowDictionary());
  await stale;
  assert.equal(calls.length, 1);
  assert.equal(page.data.allNatures.length, 0);
  page.setData({ actionCapabilities: { 'venue.approvals.update': true }, approvalFlows: [
    { id: 'saved', is_active: 1, name: 'Review', allow_user_select: 0, allow_designate_first: 0, allow_designate_next: 0,
      steps: [{ name: 'A', rules: [{ nature_ids: ['staff'], identity_scope: 'specific', specific_identity_id: 'i' }] }] }
  ] });
  read = () => ({ status: 'success', identities: [] });
  await page.loadReferenceData();
  assert.ok(notices.includes('read'));
  page.openApprovalFlowStepEditor(event({ id: 'saved' }));
  page.editRuleFlowStep(event());
  read = () => { throw new Error('unavailable'); };
  await page.loadReferenceData();
  page.editRuleFlowCondition(event());
  page.removeRuleFlowCondition(event());
  assert.equal(page.data.ruleForm._editingConditionIdx, null);
  assert.equal(page.data.ruleForm._editingStepRules[0].specificIdentityId, 'i');
  page.cancelRuleFlowStepEdit(event());
  page.removeRuleFlowStep(event());
  assert.equal(page.data.ruleForm._flowSteps.length, 1);
  await page.saveRule(event());
  assert.ok(calls.every(call => call.name === 'listIdentities'));
  read = flowDictionary;
  await page.loadReferenceData();
  page.editRuleFlowStep(event());
  page.editRuleFlowCondition(event());
  assert.equal(page.data.ruleForm._editingCondition._identityValue, 'Lead');
});

function flowFixture(call) {
  const calls = [];
  const { page, notices, open, confirm } = fixture(async request => {
    calls.push(request);
    return call ? call(request) : { status: 'success' };
  });
  page.data.rulesVenueId = 'v';
  page.refreshRules = async () => {};
  page._openApprovalFlowEditor({ id: 'flow', is_active: 1, name: 'Review',
    steps: [{ name: 'A', rules: [{ nature_ids: ['staff'] }] }, { name: 'B', rules: [] }] });
  const event = (idx = 0, value) => ({
    currentTarget: { dataset: { idx, ruleRevision: page.data.ruleEditorRevision, field: '_editingStepName' } },
    detail: { value }
  });
  return { page, notices, calls, event, open, confirm, form: page.data.ruleForm };
}

test('编辑步骤和条件时不能越层提交，删除、移动、重开或旧事件都不改上层草稿', async () => {
  const { page, form, event, calls } = flowFixture();
  const first = event();
  page.editRuleFlowStep(first);
  page.onRuleFlowSubField(event(0, 'A1'));
  await page.saveRule();
  page.removeRuleFlowStep(event());
  page.moveRuleFlowStepDown(event());
  page.moveRuleFlowStepUp(event(1));
  page.editRuleFlowStep(event(1));
  page.openAddRuleFlowStep();
  assert.equal(calls.length, 0);
  assert.deepEqual(Array.from(form._flowSteps, step => step.name), ['A', 'B']);
  const staleName = event(0, 'late');
  page.editRuleFlowCondition(event());
  const draft = form._editingCondition;
  page.removeRuleFlowCondition(event());
  page.openAddRuleFlowCondition();
  page.saveRuleFlowStep();
  page.cancelRuleFlowStepEdit();
  await page.saveRule();
  assert.equal(calls.length, 0);
  assert.equal(form._editingCondition, draft);
  assert.equal(form._editingStepRules.length, 1);
  const close = event();
  page.closeRuleEditor(close);
  page.closeRuleEditor(close);
  page.onRuleFlowSubField(staleName);
  assert.equal(form._editingCondition, null);
  assert.equal(form._editingStepName, 'A1');
  page.cancelRuleFlowStepEdit();
  page.removeRuleFlowStep(first);
  await page.saveRule(first);
  assert.equal(calls.length, 0);
  assert.deepEqual(Array.from(form._flowSteps, step => step.name), ['A', 'B']);
  const move = event();
  page.moveRuleFlowStepDown(move);
  page.removeRuleFlowStep(move);
  assert.deepEqual(Array.from(form._flowSteps, step => step.name), ['B', 'A']);
});

test('条件选取和取消逐层回退，只有保存步骤后整流写入，业务拒绝可保留草稿重试并按接口重开', async () => {
  let denied = true;
  const { page, form, event, calls, notices, open, confirm } = flowFixture(async () => {
    if (denied) throw Object.assign(new Error('incomplete'), { code: 'calendar_invalidRule' });
    return { status: 'success' };
  });
  page.editRuleFlowStep(event());
  page.onRuleFlowSubField(event(0, 'A1'));
  page.editRuleFlowCondition(event());
  page.onCondDeptScope(event(0, 2));
  open('dept');
  page.cancelRuleFlowCondEdit();
  await page.saveRuleFlowCondition();
  assert.equal(page.data.condMultiPickerVisible, true);
  confirm(['d2']);
  page.cancelRuleFlowCondEdit();
  assert.equal(form._editingStepRules[0].departmentScope, 'all');
  assert.equal(form._editingStepName, 'A1');
  page.editRuleFlowCondition(event());
  page.onCondDeptScope(event(0, 2));
  open('dept'); confirm(['d1']);
  page.onCondWgScope(event(0, 2));
  open('wg'); confirm(['g1']);
  await page.saveRuleFlowCondition();
  await page.saveRuleFlowCondition();
  assert.equal(form._editingStepRules.length, 1);
  assert.equal(form._editingStepRules[0].specificWorkGroupId, 'g1');
  assert.equal(form._flowSteps[0].rules[0].specificWorkGroupId, '');
  page.saveRuleFlowStep();
  page.saveRuleFlowStep();
  assert.equal(calls.length, 0);
  assert.equal(page.data.ruleEditorScrollIntoView, 'rule-flow-step-0');
  await page.saveRule();
  assert.ok(notices.pop());
  assert.equal(page.data.ruleEditorVisible, true);
  assert.equal(page.data.ruleSaving, false);
  assert.equal(form._flowSteps[0].name, 'A1');
  denied = false;
  const saving = page.saveRule();
  page.removeRuleFlowStep(event());
  page.editRuleFlowStep(event());
  await page.saveRule();
  await saving;
  assert.equal(calls.length, 2);
  assert.equal(page.data.ruleEditorVisible, false);
  const { name, data } = calls[1];
  assert.equal(name, 'saveVenueApprovalWholeFlow');
  assert.equal(data.flowId, 'flow');
  assert.deepEqual(Array.from(data.steps, step => [step.name, step.sortOrder]), [['A1', 1], ['B', 2]]);
  const saved = normalizeRule(data.steps[0].rules[0]);
  assert.equal(saved.specificDepartmentId, 'd1');
  assert.equal(saved.specificWorkGroupId, 'g1');
  page._openApprovalFlowEditor({ id: data.flowId, name: data.flowName, steps: [
    { name: data.steps[0].name, rules: [{ nature_ids: saved.natureIds, department_scope: saved.departmentScope,
      specific_department_id: saved.specificDepartmentId, work_group_scope: saved.workGroupScope,
      specific_work_group_id: saved.specificWorkGroupId }] }, { name: data.steps[1].name, rules: [] }
  ] });
  page.editRuleFlowStep(event());
  page.editRuleFlowCondition(event());
  assert.equal(page.data.ruleForm._editingStepName, 'A1');
  assert.deepEqual(Array.from(page.data.ruleForm._editingCondition.wgIds), ['g1']);
});

test('新增步骤或条件取消后保留父级，无效下标不删除首行，重复确认同一身份范围不清空', async () => {
  const { page, form, event, notices } = flowFixture();
  page.removeRuleFlowStep(event('invalid'));
  assert.equal(form._flowSteps.length, 2);
  page.openAddRuleFlowStep();
  page.onRuleFlowSubField(event(0, 'C'));
  page.openAddRuleFlowCondition();
  await page.toggleFlowNature({ currentTarget: { dataset: { id: 'staff' } } });
  page.onCondIdentScope(event(0, 2));
  await page.saveRuleFlowCondition();
  assert.ok(notices.pop());
  form._editingCondition.identIds = ['i1'];
  page.onCondIdentScope(event(0, 2));
  assert.deepEqual(Array.from(form._editingCondition.identIds), ['i1']);
  await page.saveRuleFlowCondition();
  assert.equal(page.data.ruleEditorScrollIntoView, 'rule-flow-condition-0');
  page.removeRuleFlowCondition(event(9));
  assert.equal(form._editingStepRules.length, 1);
  page.cancelRuleFlowStepEdit();
  assert.equal(page.data.ruleEditorScrollIntoView, 'rule-flow-add-step');
  assert.equal(form._flowSteps.length, 2);
});

test('流程只忽略过期或非当前层事件，当前层目标已失效时明确提示', async () => {
  const { page, form, event, notices, calls } = flowFixture();
  const stale = event();
  page.editRuleFlowStep(event());
  page.removeRuleFlowStep(stale);
  await page.saveRule();
  assert.equal(notices.length, 0);
  page.editRuleFlowCondition(event(99));
  assert.equal(notices.pop(), 'changed');
  page.editRuleFlowCondition(event());
  page.onCondDeptScope(event(0, 9));
  assert.equal(notices.pop(), 'changed');
  form._editingCondition = null;
  await page.saveRuleFlowCondition();
  assert.equal(notices.pop(), 'changed');
  page.openCondMultiPicker({ currentTarget: { dataset: { target: 'dept' } } });
  assert.equal(notices.pop(), 'changed');
  page.cancelRuleFlowCondEdit();
  page.cancelRuleFlowStepEdit();
  page.removeRuleFlowStep(event(null));
  assert.equal(notices.pop(), 'changed');
  page.removeRuleFlowStep(event('1bad'));
  assert.equal(notices.pop(), 'changed');
  page.removeRuleFlowStep(event(99));
  assert.equal(notices.pop(), 'changed');
  assert.equal(calls.length, 0);
  assert.equal(form._flowSteps.length, 2);
});

test('指定审批人保存时区分结果未确认、明确拒绝和成功后刷新失败，不自动重发', async () => {
  const feedback = localRequire('../../../../locales/zh-CN/requestFeedback');
  const calls = [];
  const outcomes = ['unrecognized_response', 'error', 'forbidden', 'invalid_params', 'success'];
  const { page, notices, dialogs } = fixture(async request => {
    calls.push(request);
    return { status: outcomes.shift() };
  });
  page.setData({
    rulesVenueId: 'v', ruleEditId: 'r',
    ruleForm: { ruleType: 'person', approverAssignmentId: 'job', approverHrId: 'h', approverIdentityId: 'hidden' },
    bookingApproverOptions: [{ assignmentId: 'job', hrId: 'h', name: 'Member' }]
  });
  page.refreshBookingRuleReferences();
  page.refreshRules = async () => { throw new Error('refresh failed'); };
  const expected = ['unknown', 'unknown', feedback.forbidden, feedback.invalidInput];
  for (const [i, notice] of expected.entries()) {
    await page.saveRule(editorEvent(page));
    assert.equal(calls.length, i + 1);
    assert.equal(notices.pop(), notice);
    assert.equal(page.data.ruleEditorVisible, true);
    assert.equal(page.data.ruleSaving, false);
    assert.equal(page.data.bookingApproverValue[0].assignmentId, 'job');
  }
  await page.saveRule(editorEvent(page));
  assert.equal(calls.length, 5);
  assert.equal(notices.pop(), feedback.readFailed);
  assert.equal(dialogs.at(-1).title, page.data.localeCopy.bookingRuleSaved);
  assert.equal(dialogs.at(-1).showCancel, false);
  assert.equal(notices.length, 0);
  assert.equal(page.data.ruleEditorVisible, false);
  assert.equal(page.data.ruleSaving, false);
  for (const call of calls) {
    assert.equal(call.name, 'saveVenueBookingRule');
    assert.equal(call.data.approverAssignmentId, 'job');
    assert.equal(call.data.approverHrId, 'h');
    assert.equal(call.data.approverIdentityId, '');
  }
});

test('预约审批人同部门同名组保留候选标签，取消、提交和重开均使用原岗位', async () => {
  const calls = [];
  const { page } = fixture(async request => { calls.push(request); return { status:'success' }; });
  const options = ['One · M', 'M', 'Two · M'].map((workGroup, index) => {
    const department = index === 2 ? 'Two' : 'One';
    return { name:'Member', hrId:'h', assignmentId:'a' + index, department, workGroup,
      identity:'Reviewer', assignmentNatureName:'Staff', assignmentLabel:['Reviewer', department, workGroup].join(' · ') };
  });
  const model = localRequire('../../package-resources/components/personnel-picker/personnelPickerModel');
  const candidates = model.normalizeOptions(options, 'assignment');
  const group = tags => tags.find(tag => tag.kind === 'workGroup').text;
  const expected = index => group(model.roleTags(candidates[index], 'Member'));
  const shown = () => group(page.data.ruleForm._approverTags);
  assert.notEqual(expected(0), expected(1));
  Object.assign(page.data, { rulesVisible:true, rulesVenueId:'v', ruleEditorType:'booking', ruleEditId:'r',
    bookingApproverOptions:options, ruleForm:{ ruleType:'person', approverAssignmentId:'a1', approverHrId:'h' } });
  page.refreshBookingRuleReferences();
  assert.equal(shown(), expected(1));
  page.openBookingApproverPicker();
  page.confirmBookingApprover({ detail:{ items:[candidates[0]] } });
  assert.equal(shown(), expected(0));
  assert.equal(page.data.bookingApproverValue[0].workGroup, 'One · M');
  page.openBookingApproverPicker(); page.closeBookingApproverPicker();
  assert.equal(shown(), expected(0));
  page.loadOpenRules = page.loadActivityRules = page.loadApprovalFlow = () => {};
  page.loadBookingRuleReferences = () => page.refreshBookingRuleReferences();
  page.loadBookingRules = () => {
    const saved = calls[0].data;
    page.data.bookingRules = [{ id:saved.id, rule_type:saved.ruleType,
      approver_assignment_id:saved.approverAssignmentId, approver_hr_id:saved.approverHrId }];
  };
  await page.saveRule();
  assert.equal(calls.length, 1);
  assert.equal(calls[0].data.approverAssignmentId, 'a0');
  assert.equal(calls[0].data.approverHrId, 'h');
  assert.equal(JSON.stringify(calls[0].data).includes(expected(0)), false);
  page.openRuleEditor({ currentTarget:{ dataset:{ type:'booking', id:'r' } } });
  assert.equal(shown(), expected(0));
  page.openBookingApproverPicker();
  page.confirmBookingApprover({ detail:{ items:[candidates[2]] } });
  assert.equal(shown(), expected(2));
  assert.equal(page.data.ruleForm._approverTags.find(tag => tag.kind === 'department').text, 'Two');
});

test('场地流程目录按部门区分同名职能组，搜索保留原名，提交和重开使用原编号', async () => {
  const departments = [{id:'d1',name:'One'}, {id:'d2',name:'Two'}];
  const workGroups = [{id:'g1',departmentId:'d1',name:'One · M'},
    {id:'g2',departmentId:'d1',name:'M'}, {id:'g3',departmentId:'d2',name:'Two · M'}];
  const { page, open, confirm, current } = fixture(async request => {
    assert.ok(['listDepartments', 'listWorkGroups'].includes(request.name));
    return request.name === 'listDepartments' ? { status:'success', departments } : { status:'success', workGroups };
  });
  const distinct = localRequire('../../../../locales/zh-CN/personnelPicker').groupWithDepartment('M', '');
  await page.loadFlowReferenceData();
  open('dept'); confirm(['d1']); open('wg');
  assert.equal(page.data.condMultiPickerFilters[0].defaultId, 'd1');
  assert.deepEqual(Array.from(page.data.condMultiPickerItems, row => [row.id, row.name, row.departmentName]),
    [['g1',distinct,'One'], ['g2','M','One']]);
  assert.equal(page.data.condMultiPickerItems[0].originalName, 'One · M');
  confirm(['g1']);
  assert.equal(current()._workGroupRows[0].name, distinct);
  assert.equal(current()._workGroupRows[0].departmentName, 'One');
  await page.saveRuleFlowCondition();
  const saved = normalizeRule(page.data.ruleForm._editingStepRules[0]);
  assert.equal(saved.specificDepartmentId, 'd1');
  assert.equal(saved.specificWorkGroupId, 'g1');
  page._revealRuleEditorPart = () => {};
  page.editRuleFlowCondition({ currentTarget:{ dataset:{idx:0} } });
  assert.equal(current()._workGroupRows[0].name, distinct);
  open('dept'); confirm(['d2']); open('wg');
  assert.equal(page.data.condMultiPickerFilters[0].defaultId, 'd2');
  assert.deepEqual(Array.from(page.data.condMultiPickerValues), []);
  assert.deepEqual(Array.from(page.data.condMultiPickerItems, row => [row.id, row.name, row.originalName]), [['g3','M','Two · M']]);
  confirm(['g3']);
  assert.equal(current()._workGroupRows[0].departmentName, 'Two');
  assert.equal(workGroups[0].name, 'One · M');
  assert.equal(workGroups[2].name, 'Two · M');
});
