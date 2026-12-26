'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { validateConditionShape } = require('../src/modules/audit/services/auditWorkflowPolicy');
const model = require('../../miniprogram/components/personnel-picker/personnelPickerModel');
const copy = require('../../miniprogram/locales/zh-CN/scoringExtension');

function harness() {
  const filename = path.resolve(__dirname, '../../miniprogram/subpackages/scoring/pages/admin/modules/auditBehavior.js');
  const issues = [], calls = [];
  const context = {
    module: { exports: {} }, Behavior: value => value,
    require(name) {
      if (name.endsWith('/actionFeedback')) return message => issues.push(message);
      if (name.endsWith('/adminUtils')) return { showShortToast: message => issues.push(message) };
      if (name.endsWith('/auditConditionView') || name.includes('/locales/')) return require(path.resolve(path.dirname(filename), name));
      return {};
    }
  };
  vm.runInNewContext(fs.readFileSync(filename, 'utf8'), context, { filename });
  const page = {
    ...context.module.exports.methods,
    data: {
      ...context.module.exports.data, authorizationEnforced: true, auditTemplateDirectoryReady: true,
      departmentList: [{id: 'd1', name: 'One'}, {id: 'd2', name: 'Two'}, {id: 'd3', name: 'Three'}],
      workGroupList: [{id: 'g1', name: 'Group', departmentId: 'd1'}, {id: 'g2', name: 'Group', departmentId: 'd2'}],
      identityList: [{id: 'i1', name: 'Officer', natureIds: ['n1']}, {id: 'i2', name: 'Member', natureIds: ['n2']}]
    },
    _hrList: [
      {id: 'h1', name: 'A', assignments: [
        {assignmentId: 'a1', assignmentLabel: 'One', department: 'One', identity: 'Officer', workGroup: 'Group', assignmentNatureName: 'Staff'},
        {assignmentId: 'a2', assignmentLabel: 'Two', department: 'Two', identity: 'Member', assignmentNatureName: 'Trainee'}
      ]},
      {id: 'h2', name: 'B', assignments: [{assignmentId: 'a3', assignmentLabel: 'Three'}]},
      {id: 'h3', name: 'C', assignments: []}
    ],
    setData(values, done) {
      for (const [key, value] of Object.entries(values)) {
        const parts = key.split('.');
        const last = parts.pop();
        parts.reduce((obj, field) => obj[field], this.data)[last] = value;
      }
      if (done) done();
    },
    setLoading() {},
    loadAuditFlowTemplates() {
      this.data.auditFlowTemplates = [{...calls[0].body, id: 'saved'}];
    },
    async callCloud(name, body) {
      calls.push({name, body: JSON.parse(JSON.stringify(body))});
      return { status: 'success' };
    }
  };
  page.startCreateAuditTemplate();
  return {page, issues, calls};
}

const event = dataset => ({currentTarget: {dataset}});
const people = event({target: 'personHrIds'});
const index = event({index: 0});

test('审批模板：步骤和发起人共用岗位组件，按实际岗位保存，回读不改变多岗绑定及指定权限', async () => {
  const {page, calls} = harness();
  page.onAuditTemplateFieldInput({...event({field: 'name'}), detail: {value: 'Process'}});
  page.openStarterConditionEditor();
  page.onStarterConditionTypeChange({detail: {value: 1}});
  page.openStarterConditionPicker(people);
  const options = model.normalizeOptions(page.data.auditAssignmentPickerOptions, 'assignment');
  assert.deepEqual(options.map(item => item.selectionKey), ['a1', 'a2', 'a3']);
  assert.deepEqual(model.filterOptions(options, {nature: 'Staff', department: 'One', identity: 'Officer', workGroup: 'Group'}).map(item => item.selectionKey), ['a1']);
  page.confirmAuditAssignmentPicker({detail: {keys: ['a2', 'a1', 'a2'], items: [{hrId: 'wrong'}]}});
  assert.equal(page.data.auditStarterConditionForm.assignmentNames, 'A · Two、A · One');
  await page.confirmStarterCondition();
  page.openAuditTemplateStepEditor();
  page.onAuditTemplateStepField({...event({field: 'name'}), detail: {value: 'Step'}});
  page.onStepApproverDesignationChange(event({enabled: true}));
  page.openStepConditionEditor();
  page.onConditionTypeChange({detail: {value: 1}});
  page.openStepConditionPicker(people);
  page.confirmAuditAssignmentPicker({detail: {keys: ['a1', 'a3']}});
  await page.confirmStepCondition();
  page.confirmAuditTemplateStep();
  await page.saveAuditFlowTemplate();
  assert.equal(calls.length, 1);
  assert.equal(calls[0].name, 'saveAuditFlowTemplate');
  const {starterConditions, steps} = calls[0].body;
  assert.deepEqual(starterConditions[0], {conditionType: 'person', natureIds: null, personHrIds: 'h1', assignmentIds: 'a2,a1'});
  assert.deepEqual(steps[0].conditions[0], {conditionType: 'person', natureIds: null, personHrIds: 'h1,h2', assignmentIds: 'a1,a3'});
  assert.equal(steps[0].allowApproverDesignation, true);
  for (const condition of [...starterConditions, ...steps[0].conditions]) assert.ok(validateConditionShape(condition).ok);
  page.editAuditTemplate(event({id: 'saved'}));
  page.openStarterConditionEditor(index);
  page.openStarterConditionPicker(people);
  assert.deepEqual(Array.from(model.selectedKeys(page.data.auditAssignmentPickerValue, 'assignment')), ['a2', 'a1']);
  page.closeAuditAssignmentPicker();
  assert.equal(page.data.auditStarterConditionForm.assignmentIds, 'a2,a1');
  page.closeStarterConditionEditor();
  page.openAuditTemplateStepEditor(index);
  page.openStepConditionEditor(index);
  page.openStepConditionPicker(people);
  assert.deepEqual(Array.from(page.data.auditAssignmentPickerValue), ['a1', 'a3']);
  page.confirmAuditAssignmentPicker({detail: {keys: []}});
  for (const field of ['personHrIds', 'personHrNames', 'assignmentIds', 'assignmentNames']) assert.equal(page.data.auditStepConditionForm[field], '');
  await page.confirmStepCondition();
  assert.equal(page.data.auditStepConditionEditorVisible, true);
  assert.equal(page.data.auditTemplateStepForm.conditions[0].assignmentIds, 'a1,a3');
});

for (const owner of ['Step', 'Starter']) {
  test(owner + '：重开同名组保留部门，变更部门后不隐删旧组，失效组不能进入条件', async () => {
    const {page, issues} = harness();
    const open = () => page['open' + owner + 'ConditionEditor'](index);
    const pick = (target, ids) => {
      page['open' + owner + 'ConditionPicker'](event({target}));
      page.confirmAuditMultiPicker({detail: {ids}});
    };
    const confirm = () => page['confirm' + owner + 'Condition']();
    const conditions = () => owner === 'Step' ? page.data.auditTemplateStepForm.conditions : page.data.auditTemplateForm.starterConditions;
    conditions().push(page._auditResolveCondition({conditionType: 'identity_scope', natureIds: ['n1'],
      departmentScope: 'specific', specificDepartmentId: 'd1,d2', workGroupScope: 'specific', specificWorkGroupId: 'g1,g2', identityScope: 'all'}));
    open();
    const form = page.data['audit' + owner + 'ConditionForm'];
    assert.deepEqual(Array.from(form.selectedGroups, item => [item.name, item.departmentName]), [['Group', 'One'], ['Group', 'Two']]);
    pick('specificDepartmentId', ['d2']);
    assert.equal(form.specificWorkGroupId, 'g1,g2');
    await confirm();
    assert.equal(issues.pop(), copy.participantScope.groupMismatch);
    assert.equal(conditions()[0].specificDepartmentId, 'd1,d2');
    pick('specificWorkGroupId', ['g2']);
    assert.deepEqual(Array.from(form.selectedGroups, item => item.departmentName), ['Two']);
    pick('specificDepartmentId', ['d1', 'd2']);
    await confirm(); assert.ok(issues.pop().includes('One'));
    pick('specificDepartmentId', ['d2']);
    const groups = page.data.workGroupList;
    page.data.workGroupList = [];
    await confirm(); assert.equal(issues.pop(), copy.participantScope.unavailable);
    page.data.workGroupList = groups;
    await confirm(); assert.equal(conditions()[0].specificWorkGroupId, 'g2');
    open(); assert.equal(page.data['audit' + owner + 'ConditionForm'].selectedGroups[0].departmentName, 'Two');
    page['on' + owner + 'ConditionFieldClear'](event({field: 'specificWorkGroupId'}));
    await confirm(); assert.ok(issues.pop()); assert.equal(conditions()[0].specificWorkGroupId, 'g2');
  });

  test(owner + '：旧岗位无法核实保留原选择，目录失效和无效输入不覆盖表单', async () => {
    const {page, issues} = harness();
    const old = {conditionType: 'person', natureIds: ['n1'], assignmentIds: 'a1,old', personHrIds: 'h1,h2'};
    const conditions = owner === 'Step' ? page.data.auditTemplateStepForm.conditions : page.data.auditTemplateForm.starterConditions;
    conditions.push(page._auditResolveCondition(old));
    page['open' + owner + 'ConditionEditor'](index);
    const form = page.data['audit' + owner + 'ConditionForm'];
    assert.ok(form.assignmentNames.includes(copy.unavailableAssignment));
    const open = () => page['open' + owner + 'ConditionPicker'](people);
    open();
    const options = model.normalizeOptions(page.data.auditAssignmentPickerOptions, 'assignment');
    assert.ok(options.some(item => item.assignmentId === 'old' && item.name === copy.unavailableAssignment));
    assert.ok(page.data.auditAssignmentPickerHint);
    page.confirmAuditAssignmentPicker({detail: {keys: ['a1', 'old']}});
    assert.equal(issues.pop(), copy.participantScope.unavailable);
    assert.equal(page.data.auditAssignmentPickerVisible, true);
    page.closeAuditAssignmentPicker();
    assert.equal(form.assignmentIds, 'a1,old');
    page.data.auditTemplateDirectoryReady = false;
    open();
    assert.equal(page.data.auditAssignmentPickerVisible, false);
    assert.equal(issues.pop(), 'unavailable');
    page.data.auditTemplateDirectoryReady = true;
    open();
    page.confirmAuditAssignmentPicker({detail: {keys: ['h3']}});
    assert.equal(form.assignmentIds, 'a1,old');
    page.confirmAuditAssignmentPicker({detail: {keys: ['a1']}});
    await page['confirm' + owner + 'Condition']();
    const saved = (owner === 'Step' ? page.data.auditTemplateStepForm.conditions : page.data.auditTemplateForm.starterConditions)[0];
    assert.equal(saved.assignmentIds, 'a1');
    assert.equal(saved.personHrIds, 'h1');
    assert.deepEqual(Array.from(saved.natureIds), ['n1']);
  });

  test(owner + '：部门、职能组和身份按工作性质和部门限制，取消不改原值', () => {
    const {page, issues} = harness();
    page['open' + owner + 'ConditionEditor']();
    const form = page.data['audit' + owner + 'ConditionForm'];
    const open = target => page['open' + owner + 'ConditionPicker'](event({target}));
    const confirm = ids => page.confirmAuditMultiPicker({detail: {ids}});
    open('specificWorkGroupId');
    assert.equal(page.data.auditMultiPickerDeptTabs.length, 0);
    assert.equal(page.data.auditMultiPickerFilters[0].key, 'deptId');
    assert.deepEqual(Array.from(page.data.auditMultiPickerFilters[0].options, item => item.id), ['d1', 'd2']);
    assert.deepEqual(Array.from(page.data.auditMultiPickerItems, item => item.deptId), ['d1', 'd2']);
    assert.deepEqual(Array.from(page.data.auditMultiPickerItems, item => [item.id, item.name, item.departmentName]), [
      ['g1', 'Group', 'One'], ['g2', 'Group', 'Two']
    ]);
    page.closeAuditMultiPicker();
    assert.equal(page.data.auditMultiPickerFilters.length, 0);
    form.departmentScope = 'specific';
    open('specificDepartmentId');
    confirm(['d1', 'd2', 'd3']);
    assert.equal(form.specificDepartmentName, 'One、Two、Three');
    open('specificWorkGroupId');
    assert.equal(page.data.auditMultiPickerFilters.length, 0);
    assert.deepEqual(Array.from(page.data.auditMultiPickerDeptTabs, item => item.deptName), ['One', 'Two', 'Three']);
    assert.deepEqual(Array.from(page.data.auditMultiPickerItems, item => item.departmentName), ['One', 'Two']);
    confirm(['g1']);
    assert.ok(issues.pop().includes('Two'));
    assert.equal(page.data.auditMultiPickerVisible, true);
    assert.equal(form.specificWorkGroupId, '');
    confirm(['g1', 'g2']);
    assert.equal(form.specificWorkGroupId, 'g1,g2');
    open('specificWorkGroupId');
    assert.deepEqual(Array.from(page.data.auditMultiPickerValue), ['g1', 'g2']);
    page.closeAuditMultiPicker();
    assert.equal(form.specificWorkGroupId, 'g1,g2');
    open('specificIdentityId');
    assert.equal(page.data.auditMultiPickerVisible, false);
    form.natureIds = ['n1'];
    open('specificIdentityId');
    assert.deepEqual(Array.from(page.data.auditMultiPickerItems, item => item.id), ['i1']);
    confirm(['i2']);
    assert.equal(form.specificIdentityId, '');
    assert.equal(page.data.auditMultiPickerVisible, true);
    confirm(['i1']);
    assert.equal(form.specificIdentityName, 'Officer');
    page['on' + owner + 'ConditionFieldClear'](event({field: 'specificIdentityId'}));
    assert.equal(form.specificIdentityName, '');
    assert.equal(page.data.auditMultiPickerVisible, false);
  });
}
