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
      if (name.endsWith('/orgSession')) return {beginRequest: () => ({}), isRequestCurrent: () => true};
      if (name.endsWith('/personnelPickerModel')) return model;
      if (name.endsWith('/actionFeedback')) return message => issues.push(message);
      if (name.endsWith('/adminUtils')) return { showShortToast: message => issues.push(message) };
      if (name.endsWith('/auditConditionView') || name.endsWith('/workGroupScope') || name.endsWith('/operationEvents') || name.includes('/locales/')) return require(path.resolve(path.dirname(filename), name));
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

test('指定人员时按实际用途提示空选择，旧岗位缺失仍提示不可用', async () => {
  const messages = require('../../miniprogram/locales/zh-CN/generated/subpackages/scoring/pages/admin/modules/auditBehavior');
  const {page, calls, issues} = harness();
  const empty = {conditionType: 'person', assignmentIds: '', personHrIds: ''};
  page.data.auditStepConditionForm = empty;
  page.data.auditStarterConditionForm = empty;
  await page.confirmStepCondition();
  await page.confirmStarterCondition();
  for (const assignmentIds of ['', 'removed', 'a3']) {
    page.data.auditStarterConditionForm = {...empty, personHrIds: 'h1', assignmentIds};
    await page.confirmStarterCondition();
  }
  page.data.authorizationEnforced = false;
  await page.grantVerificationPermission();
  assert.ok(issues.every(Boolean));
  assert.deepEqual(issues, [messages.copy_e5d78a79f7, messages.starterRequired,
    ...Array(3).fill(copy.participantScope.unavailable), messages.verificationGranteeRequired]);
  assert.equal(calls.length, 0);
});

test('审批新模板：切到岗位或提交人不带临时性质，仍按岗位去重保存并回读', async () => {
  const {page, calls} = harness();
  page.data.auditNatureList = [{id: 'n1', name: 'Staff'}];
  page.onAuditTemplateFieldInput({...event({field: 'name'}), detail: {value: 'Process'}});
  page.openStarterConditionEditor();
  await page.toggleAuditNature(event({target: 'starter', id: 'n1'}));
  assert.deepEqual(Array.from(page.data.auditStarterConditionForm.natureIds), ['n1']);
  page.onStarterConditionTypeChange({detail: {value: 1}});
  page.openStarterConditionPicker(people);
  page.confirmAuditAssignmentPicker({detail: {keys: ['a2', 'a1', 'a2']}});
  await page.confirmStarterCondition();
  page.openAuditTemplateStepEditor();
  page.onAuditTemplateStepField({...event({field: 'name'}), detail: {value: 'Step'}});
  page.onStepApproverDesignationChange(event({enabled: true}));
  page.openStepConditionEditor();
  await page.toggleAuditNature(event({target: 'step', id: 'n1'}));
  assert.deepEqual(Array.from(page.data.auditStepConditionForm.natureIds), ['n1']);
  page.onConditionTypeChange({detail: {value: 2}});
  await page.confirmStepCondition();
  page.confirmAuditTemplateStep();
  await page.saveAuditFlowTemplate();
  assert.equal(calls.length, 1);
  const {starterConditions, steps} = calls[0].body;
  assert.deepEqual(starterConditions[0], {conditionType: 'person', natureIds: null, assignmentIds: 'a2,a1', personHrIds: 'h1'});
  assert.deepEqual(steps[0].conditions[0], {conditionType: 'submitter', natureIds: null});
  assert.equal(steps[0].allowApproverDesignation, true);
  page.editAuditTemplate(event({id: 'saved'}));
  assert.equal(page.data.auditTemplateForm.starterConditions[0].natureIds, null);
  assert.equal(page.data.auditTemplateForm.starterConditions[0].assignmentIds, 'a2,a1');
});

test('审批已有模板：来回切换方式保留原性质，新增条件不改变已有提交兼容规则', async () => {
  const {page} = harness();
  page.data.auditNatureList = [{id: 'n1', name: 'Staff'}];
  const original = {conditionType: 'person', natureIds: ['n1'], assignmentIds: 'a1', personHrIds: 'h1'};
  page._hrList[1].assignments[0].assignmentNature = 'n1';
  page.data.auditFlowTemplates = [{id: 'saved', starterConditions: [original], steps: []}];
  page.editAuditTemplate(event({id:'saved'}));
  page.openStarterConditionEditor(index);
  page.onStarterConditionTypeChange({detail: {value: 0}});
  await page.toggleAuditNature(event({target: 'starter', id: 'n1'}));
  page.onStarterConditionTypeChange({detail: {value: 1}});
  await page.confirmStarterCondition();
  assert.deepEqual(Array.from(page.data.auditTemplateForm.starterConditions[0].natureIds), ['n1']);
  page.openStarterConditionEditor();
  await page.toggleAuditNature(event({target: 'starter', id: 'n1'}));
  page.onStarterConditionTypeChange({detail: {value: 1}});
  page.openStarterConditionPicker(people);
  page.confirmAuditAssignmentPicker({detail: {keys: ['a3']}});
  await page.confirmStarterCondition();
  assert.deepEqual(Array.from(page.data.auditTemplateForm.starterConditions[1].natureIds), ['n1']);
});

test('审批模板：不同岗位按编号区分，原限制不放宽，新增岗位不继承临时性质，提交人须明确选择', async () => {
  const {page, issues, calls} = harness();
  const labels = require('../../miniprogram/locales/zh-CN/auditConditions');
  const relation = require('../../miniprogram/locales/zh-CN/identityNatureRelations');
  page.data.auditNatureList = [{id:'n1',name:'Same'},{id:'n2',name:'Same'}];
  const scope = {conditionType:'identity_scope', natureIds:['n1'], departmentScope:'all', workGroupScope:'all', identityScope:'all'};
  page.data.auditFlowTemplates = [{id:'saved', name:'Existing', starterConditions:[scope],
    steps:[{name:'Review', conditions:[scope], allowApproverDesignation:true}]}];
  page.editAuditTemplate(event({id:'saved'}));
  const pick = async keys => {
    page.onStarterConditionTypeChange({detail:{value:1}});
    page.openStarterConditionPicker(people);
    page.confirmAuditAssignmentPicker({detail:{keys}});
    await page.confirmStarterCondition();
  };
  page.openStarterConditionEditor(index);
  await pick(['a2']);
  assert.equal(issues.pop(),labels.assignmentNatureUnknown);
  page._hrList[0].assignments[0].assignmentNature='n1';
  page._hrList[0].assignments[1].assignmentNature='n2';
  await pick(['a2']);
  assert.equal(issues.pop(),labels.assignmentNatureMismatch);
  assert.equal(page.data.auditStarterConditionEditorVisible,true);
  page.closeStarterConditionEditor();
  page.openStarterConditionEditor();
  await page.toggleAuditNature(event({target:'starter',id:'n1'}));
  await pick(['a2','a2']);
  page.openAuditTemplateStepEditor(index);
  page.openStepConditionEditor();
  await page.toggleAuditNature(event({target:'step',id:'n1'}));
  page.onConditionTypeChange({detail:{value:2}});
  assert.equal(page.data.auditStepConditionForm.chooseSubmitterNature,true);
  await page.confirmStepCondition();
  assert.equal(issues.pop(),relation.selectNatureRequired);
  await page.toggleAuditNature(event({target:'step',id:'n2'}));
  await page.confirmStepCondition();
  page.confirmAuditTemplateStep();
  await page.saveAuditFlowTemplate();
  assert.equal(calls.length,1);
  const {starterConditions,steps} = calls[0].body;
  assert.deepEqual(starterConditions[1], {conditionType:'person',assignmentIds:'a2',personHrIds:'h1',natureIds:['n2']});
  assert.deepEqual(steps[0].conditions[1],{conditionType:'submitter',natureIds:['n2']});
  assert.equal(steps[0].allowApproverDesignation,true);
});

test('审批模板：受保护区域按旧键保留不限范围，重复岗位限制冲突时不推断', async () => {
  const {page, issues} = harness();
  const labels = require('../../miniprogram/locales/zh-CN/auditConditions');
  const person = {conditionType:'person', natureIds:null, assignmentIds:'a1', personHrIds:'h1'};
  page.data.auditFlowTemplates = [{id:'saved',name:'Existing',starterConditions:[person,
    {...person, assignmentIds:'a2',natureIds:['n1']}, {...person,assignmentIds:'a2',natureIds:['n2']}],steps:[]}];
  page.editAuditTemplate(event({id:'saved'}));
  page.openStarterConditionEditor();
  page.onStarterConditionTypeChange({detail:{value:1}});
  page.openStarterConditionPicker(people);
  page.confirmAuditAssignmentPicker({detail:{keys:['a2']}});
  await page.confirmStarterCondition();
  assert.equal(issues.pop(),labels.assignmentNatureConflict);
  assert.equal(page.data.auditStarterConditionEditorVisible,true);
  page.openStarterConditionPicker(people);
  page.confirmAuditAssignmentPicker({detail:{keys:['a1']}});
  await page.confirmStarterCondition();
  assert.equal(page.data.auditTemplateForm.starterConditions[3].natureIds,null);
});

test('审批模板：重排同组岗位不能扩大原条件，旧提交人本人缺少唯一限制须明确选择', async () => {
  const {page, issues} = harness();
  const labels = require('../../miniprogram/locales/zh-CN/auditConditions');
  page.data.auditNatureList = [{id:'n1',name:'Staff'},{id:'n2',name:'Team'}];
  page._hrList[0].assignments[0].assignmentNature='n1';
  page._hrList[0].assignments[1].assignmentNature='n2';
  page.data.auditFlowTemplates = [{id:'saved',name:'Existing',starterConditions:[
    {conditionType:'person',natureIds:['n1'],assignmentIds:'a1,a2',personHrIds:'h1'}],
    steps:[{name:'Review',conditions:[{conditionType:'submitter',natureIds:null},{conditionType:'submitter',natureIds:['n1']}]}]}];
  page.editAuditTemplate(event({id:'saved'}));
  page.openStarterConditionEditor();
  page.onStarterConditionTypeChange({detail:{value:1}});
  page.openStarterConditionPicker(people);
  page.confirmAuditAssignmentPicker({detail:{keys:['a2','a1']}});
  await page.confirmStarterCondition();
  assert.equal(issues.pop(),labels.assignmentNatureMismatch);
  page.closeStarterConditionEditor();
  page.openAuditTemplateStepEditor(index);
  page.openStepConditionEditor(index);
  assert.equal(page.data.auditStepConditionForm.chooseSubmitterNature,true);
  await page.toggleAuditNature(event({target:'step',id:'n2'}));
  await page.confirmStepCondition();
  assert.deepEqual(Array.from(page.data.auditTemplateStepForm.conditions[0].natureIds),['n2']);
});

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
  test(owner + '：重开同名组保留部门，确认变更部门后取交集，失效组不能进入条件', async () => {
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
    page['open' + owner + 'ConditionPicker'](event({target:'specificDepartmentId'}));
    page.closeAuditMultiPicker();
    assert.equal(form.specificWorkGroupId, 'g1,g2');
    pick('specificDepartmentId', ['d2']);
    assert.equal(form.specificWorkGroupId, 'g2');
    assert.deepEqual(Array.from(form.selectedGroups, item => item.departmentName), ['Two']);
    form.specificWorkGroupId = 'g1';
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
    page._hrList[0].assignments[0].assignmentNature='n1';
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
    assert.equal(page.data.auditMultiPickerDeptTabs.length, 0);
    const filter = page.data.auditMultiPickerFilters[0];
    assert.equal(filter.defaultId, undefined);
    assert.equal(filter.showCounts, true);
    assert.deepEqual(Array.from(filter.options, item => item.name), ['One', 'Two', 'Three']);
    assert.deepEqual(Array.from(page.data.auditMultiPickerItems, item => item.deptId), ['d1', 'd2']);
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

  test(owner + '：指定部门清空后不扩大到全部职能组，空条件和失效部门不可保存', async () => {
    const {page, issues} = harness();
    page['open' + owner + 'ConditionEditor']();
    const form = page.data['audit' + owner + 'ConditionForm'];
    const open = target => page['open' + owner + 'ConditionPicker'](event({target}));
    const confirm = ids => page.confirmAuditMultiPicker({detail:{ids}});
    Object.assign(form, { natureIds:['n1'], departmentScope:'specific', workGroupScope:'specific', specificDepartmentId:'d1', specificWorkGroupId:'g1' });
    open('specificDepartmentId');
    page.confirmAuditMultiPicker({detail:{}});
    assert.equal(form.specificDepartmentId, 'd1');
    confirm([]);
    assert.equal(form.specificDepartmentId, '');
    assert.equal(form.specificWorkGroupId, '');
    assert.equal(form.departmentScope, 'specific');
    assert.equal(form.workGroupScope, 'specific');
    open('specificWorkGroupId');
    assert.equal(page.data.auditMultiPickerVisible, false); assert.ok(issues.pop());
    form.specificDepartmentId = 'missing';
    open('specificWorkGroupId');
    assert.equal(page.data.auditMultiPickerVisible, false);
    assert.equal(issues.pop(), copy.participantScope.unavailable);
    form.specificDepartmentId = 'd1';
    open('specificWorkGroupId'); confirm(['g1']);
    page['on' + owner + 'ConditionFieldClear'](event({field:'specificDepartmentId'}));
    assert.equal(form.specificWorkGroupId, '');
    await page['confirm' + owner + 'Condition']();
    assert.ok(issues.pop());
    assert.equal(page.data['audit' + owner + 'ConditionEditorVisible'], true);
  });
}

for (const owner of ['Step', 'Starter']) {
  test(owner + '：同人两个岗位按选择顺序分行，重开仅使用当前目录，失效项、撤权与清空不泄露旧岗位', async () => {
    const {page, issues} = harness();
    const formKey = 'audit' + owner + 'ConditionForm';
    const open = e => page['open' + owner + 'ConditionEditor'](e);
    open();
    page.data[formKey].conditionType = 'person';
    page['open' + owner + 'ConditionPicker'](people);
    page.confirmAuditAssignmentPicker({detail: {keys: ['a2', 'a1']}});
    const rows = page.data[formKey].assignmentRows;
    assert.deepEqual(Array.from(rows, row => [row.key, row.name]), [['a2','A'], ['a1','A']]);
    assert.deepEqual(Array.from(rows[0].tags, tag => tag.text), ['Trainee','Two','Member']);
    assert.deepEqual(Array.from(rows[1].tags, tag => tag.text), ['Staff','One','Group','Officer']);
    await page['confirm' + owner + 'Condition']();
    const saved = (owner === 'Step' ? page.data.auditTemplateStepForm.conditions : page.data.auditTemplateForm.starterConditions)[0];
    assert.equal(saved.assignmentRows, undefined);
    assert.equal(saved.personHrIds, 'h1');
    assert.equal(saved.assignmentIds, 'a2,a1');
    page._hrList[0].assignments.pop();
    open(index);
    assert.equal(page.data[formKey].assignmentRows[0].name, copy.unavailableAssignment);
    assert.equal(page.data[formKey].assignmentRows[1].name, 'A');
    page.data.auditTemplateDirectoryReady = false;
    open(index);
    assert.ok(page.data[formKey].assignmentRows.every(row => row.name === copy.unavailableAssignment && !row.tags.length));
    page['open' + owner + 'ConditionPicker'](people);
    assert.equal(issues.pop(), 'unavailable');
    page['on' + owner + 'ConditionFieldClear'](event({field: 'personHrIds'}));
    assert.equal(page.data[formKey].assignmentRows.length, 0);
    const markup = fs.readFileSync(path.resolve(__dirname, '../../miniprogram/subpackages/scoring/pages/admin/adminWorkbenchAudit.wxml'), 'utf8');
    assert.ok(markup.includes('wx:for="{{' + formKey + '.assignmentRows}}"'));
    assert.ok(markup.includes('<block wx:else>{{' + formKey + '.assignmentNames || '));
  });
}

test('旧规则同时指定有组和无组部门，发起与审批只校验实际有组部门，取消不改值，保存并重开不遗漏原范围', async () => {
  const { page, calls, issues } = harness();
  const condition = { conditionType: 'identity_scope', natureIds: ['n1'], departmentScope: 'specific', specificDepartmentId: 'd1,d3',
    workGroupScope: 'specific', specificWorkGroupId: 'g1', identityScope: 'all', specificIdentityId: '' };
  page.data.auditFlowTemplates = [{ id: 'template', name: 'Existing', starterType: 'conditions', starterConditions: [condition],
    steps: [{ name: 'Step', conditions: [condition], actionType: 'pass' }] }];
  page.editAuditTemplate(event({id: 'template'}));
  for (const owner of ['Starter', 'Step']) {
    if (owner === 'Step') page.openAuditTemplateStepEditor(index);
    const open = () => page['open' + owner + 'ConditionEditor'](index);
    const pick = target => page['open' + owner + 'ConditionPicker'](event({target}));
    const form = () => page.data['audit' + owner + 'ConditionForm'];
    open();
    pick('specificWorkGroupId');
    assert.equal(page.data.auditMultiPickerDeptTabs.length, 0);
    assert.equal(page.data.auditMultiPickerFilters[0].defaultId, undefined);
    assert.deepEqual(Array.from(page.data.auditMultiPickerFilters[0].options, item => item.id), ['d1', 'd3']);
    assert.deepEqual(Array.from(page.data.auditMultiPickerItems, item => item.deptId), ['d1']);
    assert.deepEqual(Array.from(page.data.auditMultiPickerItems, item => item.id), ['g1']);
    assert.deepEqual(Array.from(page.data.auditMultiPickerValue), ['g1']);
    page.closeAuditMultiPicker();
    pick('specificDepartmentId');
    page.confirmAuditMultiPicker({ detail: { ids: [] } });
    assert.equal(form().specificWorkGroupId, '');
    pick('specificWorkGroupId');
    assert.equal(page.data.auditMultiPickerVisible, false);
    assert.ok(issues.pop());
    page['close' + owner + 'ConditionEditor']();
    open();
    assert.equal(form().specificWorkGroupId, 'g1');
    assert.equal(form().specificDepartmentId, 'd1,d3');
    pick('specificWorkGroupId');
    page.confirmAuditMultiPicker({ detail: { ids: ['g1'] } });
    await page['confirm' + owner + 'Condition']();
    if (owner === 'Step') page.confirmAuditTemplateStep();
  }
  await page.saveAuditFlowTemplate();
  assert.equal(calls.length, 1);
  assert.deepEqual(calls[0].body.starterConditions, [condition]);
  assert.deepEqual(calls[0].body.steps[0].conditions, [condition]);
  page.editAuditTemplate(event({id: 'saved'}));
  page.openStarterConditionEditor(index);
  assert.equal(page.data.auditStarterConditionForm.selectedGroups[0].departmentName, 'One');
  page.closeStarterConditionEditor();
  page.openAuditTemplateStepEditor(index);
  page.openStepConditionEditor(index);
  assert.equal(page.data.auditStepConditionForm.selectedGroups[0].id, 'g1');
});

for (const owner of ['Step','Starter']) {
  test(owner + '：清空部门仅移除已知归属的组，失效旧组保留至主动移除', async () => {
    for (const clear of ['picker','field']) {
      const { page, issues } = harness();
      const conditions = () => owner === 'Step' ? page.data.auditTemplateStepForm.conditions : page.data.auditTemplateForm.starterConditions;
      conditions().push(page._auditResolveCondition({ conditionType:'identity_scope', natureIds:['n1'], departmentScope:'specific',
        specificDepartmentId:'d1', workGroupScope:'specific', specificWorkGroupId:'g1,missing', identityScope:'all' }));
      page['open' + owner + 'ConditionEditor'](index);
      const pick = (target, ids) => {
        page['open' + owner + 'ConditionPicker'](event({target}));
        page.confirmAuditMultiPicker({detail:{ids}});
      };
      if (clear === 'picker') pick('specificDepartmentId', []);
      else page['on' + owner + 'ConditionFieldClear'](event({field:'specificDepartmentId'}));
      const form = page.data['audit' + owner + 'ConditionForm'];
      assert.equal(form.specificWorkGroupId, 'missing');
      assert.equal(form.selectedGroups[0].name, copy.visibilityGroups.unavailableOption);
      pick('specificDepartmentId',['d1']);
      await page['confirm' + owner + 'Condition']();
      assert.ok(issues.pop());
      assert.equal(conditions()[0].specificWorkGroupId, 'g1,missing');
      pick('specificWorkGroupId',['g1']);
      await page['confirm' + owner + 'Condition']();
      assert.equal(conditions()[0].specificWorkGroupId, 'g1');
    }
  });
}

test('审批步骤按原顺序区分未选、暂未确认和部分缺失，目录不可用时不带出原岗位', () => {
  const {page} = harness();
  const unknown = require('../../miniprogram/locales/zh-CN/auditConditions').approvalDimensionUnavailable;
  const item = {conditionType: 'person', assignmentIds: 'a1,gone,a2', personHrIds: 'h1,h4'};
  const condition = {conditionType: 'identity_scope', departmentScope: 'specific', specificDepartmentId: 'd1,lost',
    workGroupScope: 'all', identityScope: 'specific', specificIdentityId: 'gone,i1'};
  const person = page._auditResolveCondition(item);
  assert.deepEqual(Array.from(person._personNames), ['A · One', copy.unavailableAssignment, 'A · Two']);
  assert.equal(person._fact.unresolved, true);
  assert.deepEqual(Array.from(page._auditResolveCondition({conditionType: 'person'})._personNames), []);
  assert.deepEqual(Array.from(page._auditResolveCondition({...item, assignmentIds: ''})._personNames), [unknown]);
  const dimensions = page._auditResolveCondition(condition);
  assert.deepEqual(Array.from(dimensions._deptNames), ['One', copy.visibilityGroups.unavailableOption]);
  assert.deepEqual(Array.from(dimensions._identNames), [copy.visibilityGroups.unavailableOption, 'Officer']);
  assert.equal(dimensions._fact.unresolved, true);
  page.data.auditTemplateDirectoryReady = false;
  const pending = page._auditResolveCondition(person);
  assert.deepEqual(Array.from(pending._personNames), Array(3).fill(copy.unavailableAssignment));
  assert.equal(pending._assignmentNames.length, 0);
  assert.equal(pending._fact.unresolved, true);
  assert.deepEqual(Array.from(page._auditResolveCondition(dimensions)._identNames), [unknown, unknown]);
  page.data.auditTemplateDirectoryReady = true;
  assert.deepEqual(Array.from(page._auditResolveCondition(pending)._personNames), Array.from(person._personNames));
});

test('管理端步骤摘要与展开预览保留跨部门同名组，缺失、空值与失效性质不沿用旧名称', () => {
  const { page } = harness();
  const labels = require('../../miniprogram/locales/zh-CN/auditConditions');
  page.data.auditNatureList = [{ id: 'n1', name: 'Staff' }];
  const base = { conditionType: 'identity_scope', natureIds: ['n1'], departmentScope: 'specific',
    specificDepartmentId: 'd1,d2', workGroupScope: 'specific', specificWorkGroupId: 'g1,g2', identityScope: 'all' };
  const conditions = [base, { ...base, specificWorkGroupId: 'g1,gone', specificWorkGroupName: 'Old' },
    { ...base, specificWorkGroupId: '', specificWorkGroupName: 'Old' }, { ...base, departmentScope: 'all', workGroupScope: 'all', natureIds: ['n1','lost'] }];
  const template = { id: 'saved', name: 'Flow', steps: [{name: 'Step', conditions}] };
  page.data.auditFlowTemplates = page.presentAuditFlowTemplates([template]);
  page.editAuditTemplate(event({id:'saved'}));
  for (const list of [page.data.auditFlowTemplates[0].steps[0]._resolvedConditions, page.data.auditTemplateForm.steps[0].conditions]) {
    assert.deepEqual(Array.from(list[0]._groupRows, item => [item.name,item.departmentName]), [['Group','One'],['Group','Two']]);
    assert.deepEqual(Array.from(list[1]._groupRows, item => item.name), ['Group', copy.visibilityGroups.unavailableOption]);
    assert.equal(list[2]._groupRows.length, 0);
    assert.deepEqual(Array.from(list[3]._natureLabels), ['Staff',labels.approvalDimensionUnavailable]);
    assert.equal(list[3]._groupRows.length, 0);
    for (const view of ['_approvalView', '_starterView']) {
      const row = list[0][view].groups[0].rows.find(item => item.key === 'workGroup');
      assert.equal(row.value, labels.approvalSpecifiedValues('Group（One）、Group（Two）'));
      assert.ok(list[1][view].groups[0].notice);
      assert.ok(list[3][view].groups[0].notice);
    }
  }
  page.data.workGroupList.shift();
  const again = page.presentAuditFlowTemplates(page.data.auditFlowTemplates)[0].steps[0]._resolvedConditions[0];
  assert.equal(again._groupRows[0].name, copy.visibilityGroups.unavailableOption);
  assert.equal(again._groupRows[0].departmentName, '');
  assert.equal(again._groupRows[1].departmentName, 'Two');
  const auth = require('../../miniprogram/locales/zh-CN/authorization');
  delete page.data.workGroupList[0].departmentId;
  const unknown = page._auditResolveCondition({ ...base, natureIds: [] });
  assert.equal(unknown._groupRows[1].departmentName, auth.dimensionLabel(auth.fieldLabels.departmentId, auth.permissionUnavailable));
  assert.deepEqual(Array.from(unknown._natureLabels), [labels.approvalDimensionUnavailable]);
  assert.ok(unknown._approvalView.groups[0].notice);
  page.data.auditTemplateDirectoryReady = false;
  const pending = page._auditResolveCondition(base);
  assert.equal(pending._directoryUnavailable, true);
  assert.equal(page._auditResolveCondition({ ...base, departmentScope: 'own' })._directoryUnavailable, false);
  assert.equal(page._auditResolveCondition({ conditionType: 'identity_scope', departmentScope: 'all',
    identityScope: 'all', workGroupScope: 'all' })._directoryUnavailable, false);
  page.data.auditTemplateDirectoryReady = true;
  assert.equal(page._auditResolveCondition(pending)._directoryUnavailable, false);
  page.data.auditTemplateDirectoryReady = false;
  assert.equal(pending._groupRows[1].name, labels.approvalDimensionUnavailable);
  assert.ok(pending._approvalView.groups[0].notice);
  const markup = fs.readFileSync(path.resolve(__dirname, '../../miniprogram/subpackages/scoring/pages/admin/adminWorkbenchAudit.wxml'), 'utf8');
  assert.ok(markup.includes('<audit-condition-chips conditions="{{item.conditions}}" />'));
  assert.ok(markup.includes('<audit-condition-chips conditions="{{step._resolvedConditions}}" preview="{{true}}" />'));
  assert.doesNotMatch(markup, /audit(?:Step|Starter)ConditionForm\.specificWorkGroupName/);
  const root = path.resolve(__dirname, '../../miniprogram');
  const component = '/subpackages/scoring/pages/admin/components/auditConditionChips/auditConditionChips';
  for (const [file, prefix] of [
    ['scoring/pages/admin/adminWorkbench.json', ''],
    ['workspace/pages/admin/admin.json', '/subpackages/workspace/package-resources']
  ]) {
    const config = JSON.parse(fs.readFileSync(path.join(root, 'subpackages', file), 'utf8'));
    assert.equal(config.usingComponents['audit-condition-chips'], prefix + component);
  }
  const chips = fs.readFileSync(path.join(root, component + '.wxml'), 'utf8');
  for (const token of ['wx:for="{{conditions}}"', 'wx:for="{{cond._groupRows}}"', '{{auditDimensionUnavailable}}', '{{group.name}}', 'ui-role-tag-department', '{{group.departmentName}}']) {
    assert.ok(chips.includes(token), token);
  }
  assert.ok(chips.includes('wx:elif="{{cond._directoryUnavailable}}"'));
  assert.equal(chips.split('{{alternative}}').length - 1, 1);
  const chipStyles = fs.readFileSync(path.join(root, component + '.wxss'), 'utf8');
  const styles = fs.readFileSync(path.resolve(__dirname, '../../miniprogram/subpackages/scoring/pages/admin/adminWorkbenchStyles.wxss'), 'utf8');
  for (const [css, selector] of [[styles, '.audit-step-dialog .list-main'], [styles, '.audit-template-toggle .list-main'], [chipStyles, '.audit-cond-chip'], [chipStyles, '.audit-group-text']]) {
    assert.ok(css.includes(selector), selector);
    assert.match(css.split(selector).at(-1).split('}')[0], /overflow-wrap:\s*anywhere/);
  }
});

test('多条件增删、关窗和更换部门时维持已有步骤，保存回读不传展示字段', async () => {
  const { page, calls } = harness();
  page.data.auditNatureList = [{ id: 'n1', name: 'Staff' }];
  const base = { conditionType: 'identity_scope', natureIds: ['n1'], departmentScope: 'specific',
    specificDepartmentId: 'd1,d2', workGroupScope: 'specific', specificWorkGroupId: 'g1,g2', identityScope: 'all', specificIdentityId: '' };
  const template = { id: 'saved', name:'Flow', starterType:'conditions', starterConditions:[base],
    steps:[{ name:'Step', actionType:'pass', conditions:[base, {conditionType:'submitter'}] }] };
  page.data.auditFlowTemplates = page.presentAuditFlowTemplates([template]);
  page.editAuditTemplate(event({id:'saved'}));
  page.openAuditTemplateStepEditor(index);
  const pickDepartment = () => {
    page.openStepConditionEditor(index);
    page.openStepConditionPicker(event({target:'specificDepartmentId'}));
    page.confirmAuditMultiPicker({detail:{ids:['d2']}});
    assert.equal(page.data.auditStepConditionForm.specificWorkGroupId,'g2');
  };
  pickDepartment();
  page.closeStepConditionEditor();
  page.openStepConditionEditor(index);
  assert.equal(page.data.auditStepConditionForm.selectedGroups.length, 2);
  page.closeStepConditionEditor();
  page.removeStepCondition(index);
  page.closeAuditTemplateStepEditor();
  page.openAuditTemplateStepEditor(index);
  assert.equal(page.data.auditTemplateStepForm.conditions.length, 2);
  pickDepartment();
  await page.confirmStepCondition();
  page.openStepConditionEditor(event({}));
  page.onConditionTypeChange({detail:{value:'2'}});
  await page.confirmStepCondition();
  assert.equal(page.data.auditTemplateStepForm.conditions.length, 3);
  page.removeStepCondition(event({index:1}));
  page.confirmAuditTemplateStep();
  await page.saveAuditFlowTemplate();
  assert.equal(calls.length, 1);
  assert.deepEqual(calls[0].body.steps[0].conditions, [{...base, specificDepartmentId:'d2', specificWorkGroupId:'g2'}, {conditionType:'submitter', natureIds:null}]);
  page.editAuditTemplate(event({id:'saved'}));
  assert.equal(page.data.auditTemplateForm.steps[0].conditions[0]._groupRows[0].departmentName, 'Two');
  assert.equal(page.data.auditTemplateForm.starterConditions[0].specificWorkGroupId, 'g1,g2');
});

for (const owner of ['Step', 'Starter']) {
  function fixture(condition) {
    const state = harness();
    const p = state.page;
    p.data.auditNatureList = [{ id: 'n1', name: 'Staff' }, { id: 'n2', name: 'Other' }];
    p.data.auditFlowTemplates = [{id:'saved', name:'Flow', starterType:'conditions',
      starterConditions:owner === 'Starter' ? [condition] : [],
      steps:[{name:'Step', actionType:'pass', conditions:owner === 'Step' ? [condition] : [{conditionType:'submitter'}]}]}];
    p.editAuditTemplate(event({id:'saved'}));
    const open = () => {
      if (owner === 'Step' && !p.data.auditTemplateStepEditorVisible) p.openAuditTemplateStepEditor(index);
      p['open'+owner+'ConditionEditor'](index);
    };
    return { ...state, open, form: () => p.data['audit'+owner+'ConditionForm'],
      confirm: () => p['confirm'+owner+'Condition'](),
      shown: () => p.data['audit'+owner+'ConditionEditorVisible'] };
  }
  const base = { conditionType:'identity_scope', natureIds:['n1'], departmentScope:'specific',
    specificDepartmentId:'d1', workGroupScope:'specific', specificWorkGroupId:'g1', identityScope:'specific', specificIdentityId:'i1' };
  test(owner + '：无组部门仍预填，未查到所属部门的旧组只能主动移除，取消保留原范围', async () => {
    const { page, open, form, confirm, shown, issues, calls } = fixture({ ...base, specificWorkGroupId: 'g1,orphan,unknown' });
    page.data.workGroupList.push({ id: 'orphan', name: 'Retired', departmentId: 'gone' }, { id: 'unknown', name: 'Unknown' });
    open();
    const pick = target => page['open' + owner + 'ConditionPicker'](event({target}));
    const apply = ids => page.confirmAuditMultiPicker({ detail: { ids } });
    page.data.workGroupList[0].departmentId = 'd2';
    pick('specificDepartmentId');
    apply(['d1']);
    assert.equal(form().specificWorkGroupId, 'g1,orphan,unknown');
    page.data.workGroupList[0].departmentId = 'd1';
    pick('specificDepartmentId');
    apply(['d3']);
    assert.equal(form().specificWorkGroupId, 'orphan,unknown');
    pick('specificWorkGroupId');
    const filter = page.data.auditMultiPickerFilters[0];
    assert.equal(filter.defaultId, 'd3');
    assert.deepEqual(Array.from(filter.options, item => item.id), ['d3']);
    assert.deepEqual(Array.from(page.data.auditMultiPickerItems, item => [item.id, item.removeOnly]),
      [['orphan', true], ['unknown', true]]);
    apply(['g1']);
    assert.equal(issues.pop(), copy.participantScope.unavailable);
    page.closeAuditMultiPicker();
    page['close' + owner + 'ConditionEditor']();
    open();
    assert.equal(form().specificDepartmentId, 'd1');
    assert.equal(form().specificWorkGroupId, 'g1,orphan,unknown');
    form().departmentScope = 'all';
    pick('specificWorkGroupId');
    assert.deepEqual(Array.from(page.data.auditMultiPickerItems, item => [item.id, !!item.removeOnly]),
      [['g1', false], ['g2', false], ['orphan', true], ['unknown', true]]);
    page.closeAuditMultiPicker();
    await confirm();
    assert.equal(shown(), true);
    assert.equal(issues.pop(), copy.participantScope.unavailable);
    assert.equal(calls.length, 0);
    form().departmentScope = 'specific';
    form().specificDepartmentId = 'd1,gone';
    pick('specificWorkGroupId');
    assert.equal(page.data.auditMultiPickerVisible, false);
    assert.equal(issues.pop(), copy.participantScope.unavailable);
  });

  test(owner+'：未重新编辑的条件在保存前也要复核当前目录，失效后不发送请求', async () => {
    for (const condition of [
      {...base, specificWorkGroupId:'g1,missing'}, {...base, specificDepartmentId:'d1,missing'},
      {...base, specificIdentityId:'i1,missing'}, {...base, natureIds:[]}, {...base, specificIdentityId:'i2'}, {...base, natureIds:['n1','gone']},
      {conditionType:'person', personHrIds:'h1', assignmentIds:'a1,old'},
      {conditionType:'person', personHrIds:'h2', assignmentIds:'a1'},
      {conditionType:'person', personHrIds:'h1', assignmentIds:''}
    ]) {
      const { page, calls, issues } = fixture(condition);
      await page.saveAuditFlowTemplate();
      assert.equal(calls.length, 0, JSON.stringify(condition));
      assert.ok(issues.length);
      assert.equal(page.data.auditTemplateForm.id, 'saved');
    }
    const valid = fixture({ ...base, natureIds:null });
    await valid.page.saveAuditFlowTemplate();
    assert.equal(valid.calls.length,1);
    valid.page.editAuditTemplate(event({id:'saved'}));
    valid.open();
    assert.equal(valid.form().specificWorkGroupId,'g1');
    assert.equal(valid.form().natureIds,null);
  });
  test(owner+'：失效岗位或身份类别不能确认，重选后只保存当前岗位', async () => {
    const invalid = fixture({...base, specificIdentityId:'i1,missing'});
    invalid.open();
    await invalid.confirm();
    assert.equal(invalid.shown(),true);
    assert.equal(invalid.issues.pop(),copy.participantScope.unavailable);
    const {page, form, open, shown, confirm, calls, issues} = fixture({conditionType:'person', personHrIds:'h1,h2', assignmentIds:'a1,old'});
    open();
    await confirm();
    assert.equal(shown(),true);
    assert.equal(issues.pop(),copy.participantScope.unavailable);
    assert.equal(form().assignmentIds,'a1,old');
    page['open'+owner+'ConditionPicker'](people);
    page.confirmAuditAssignmentPicker({detail:{keys:['a2','a1']}});
    await confirm();
    assert.equal(shown(),false);
    if (owner === 'Step') page.confirmAuditTemplateStep();
    await page.saveAuditFlowTemplate();
    assert.equal(calls.length,1);
    page.editAuditTemplate(event({id:'saved'}));
    open();
    assert.equal(form().assignmentIds,'a2,a1');
    assert.equal(form().personHrIds,'h1');
  });
  test(owner+'：目录重读期间隐藏旧候选，迟到结果仅刷新仍在编辑的草稿', async () => {
    const {page, form, open, confirm, shown} = fixture(base);
    open();
    page['open'+owner+'ConditionPicker'](event({target:'specificWorkGroupId'}));
    let complete;
    page.data.loadingMap = {};
    page.data.actionCapabilities = {'audit.templateCandidates.read':true};
    page.callCloud = () => new Promise(resolve => {complete=resolve;});
    const loading = page.loadAuditEditorData();
    assert.equal(page.data.auditMultiPickerVisible,false);
    const unknown = require('../../miniprogram/locales/zh-CN/auditConditions').approvalDimensionUnavailable;
    assert.equal(form().specificDepartmentName,unknown);
    assert.equal(form().specificIdentityName,unknown);
    assert.equal(form().selectedGroups[0].name,unknown);
    await confirm();
    assert.equal(shown(),true);
    page['close'+owner+'ConditionEditor']();
    complete({status:'success',data:{departments:[{id:'d1',name:'New'}],identities:[{id:'i1',name:'Updated',natureIds:['n1']}],
      workGroups:[],natures:page.data.auditNatureList,people:[]}});
    await loading;
    assert.equal(shown(),false);
    open();
    assert.equal(form().specificDepartmentName,'New');
    assert.equal(form().specificIdentityName,'Updated');
    assert.equal(form().selectedGroups[0].name,copy.visibilityGroups.unavailableOption);
    await confirm();
    assert.equal(shown(),true);
  });
  test(owner+'：旧确认晚于取消、重开时不写入新一轮编辑', async () => {
    const {page,open,form,confirm,shown} = fixture(base);
    open();
    let finish;
    page._confirmAuditNature = () => new Promise(resolve => {finish=resolve;});
    const waiting = confirm();
    page['close'+owner+'ConditionEditor']();
    open();
    page['on'+owner+'ConditionFieldClear'](event({field:'specificWorkGroupId'}));
    finish(true);
    await waiting;
    assert.equal(shown(),true);
    assert.equal(form().specificWorkGroupId,'');
  });
  test(owner+'：失效性质可见且可单独撤销，取消重开不改旧值', async () => {
    const {page, form, open, confirm, shown} = fixture({...base,natureIds:['n1','gone']});
    open();
    assert.equal(form().natureOptions.find(item => item.id === 'gone').name,copy.visibilityGroups.unavailableOption);
    await confirm();
    assert.equal(shown(),true);
    const remove = () => page.toggleAuditNature(event({target:owner.toLowerCase(),id:'gone'}));
    await remove();
    assert.equal(form().natureOptions.some(item=>item.id==='gone'),false);
    page['close'+owner+'ConditionEditor']();
    open();
    assert.deepEqual(Array.from(form().natureIds), ['n1','gone']);
    await remove();
    await confirm();
    assert.equal(shown(),false);
  });
}

function auditGroupDialog(page, owner) {
  const file = path.resolve(__dirname, '../../miniprogram/components/scoring-object-picker/scoring-object-picker.js');
  let component;
  vm.runInNewContext(fs.readFileSync(file, 'utf8'), {
    Component(value) { component = value; }, require: require('node:module').createRequire(file)
  }, {filename:file});
  page['open'+owner+'ConditionPicker'](event({target:'specificWorkGroupId'}));
  const data = page.data;
  const dataset = { auditOpen:data.auditPickerRevision };
  const dialog = { ...component.methods, data:{...component.data}, events:[],
    properties:{visible:true, criterion:true, filteredBulk:true, filters:data.auditMultiPickerFilters,
      departments:data.auditMultiPickerDeptTabs, options:data.auditMultiPickerItems, value:data.auditMultiPickerValue},
    setData(patch) {
      for (const [key,value] of Object.entries(patch)) {
        const parts = key.replace(/\[(\d+)\]/g, '.$1').split('.');
        const last = parts.pop();
        parts.reduce((row,part) => row[part], this.data)[last] = value;
      }
    },
    triggerEvent(name,detail) { this.events.push({...event(dataset), name, detail}); }
  };
  component.observers['visible,value'].call(dialog,true,dialog.properties.value);
  return dialog;
}

function auditTwoConditions() {
  const state = harness();
  const page = state.page;
  page.data.auditNatureList = [{id:'n1',name:'Staff'}];
  const condition = {conditionType:'identity_scope', natureIds:['n1'], departmentScope:'specific',
    specificDepartmentId:'d1,d2', workGroupScope:'specific', specificWorkGroupId:'g1,g2', identityScope:'all'};
  page.data.auditFlowTemplates = [{id:'saved', name:'Flow', starterType:'conditions', starterConditions:[condition],
    steps:[{name:'Approve',actionType:'pass',conditions:[condition]}]}];
  page.editAuditTemplate(event({id:'saved'}));
  const open = owner => {
    if (owner === 'Step' && !page.data.auditTemplateStepEditorVisible) page.openAuditTemplateStepEditor(index);
    page['open'+owner+'ConditionEditor'](index);
  };
  const form = owner => page.data['audit'+owner+'ConditionForm'];
  return {...state,open,form};
}

for (const owner of ['Step','Starter']) {
  test(owner+'：搜索全选和取消全选只操作匹配项，取消重开不改上一轮选择', () => {
    const {page,open,form} = auditTwoConditions();
    page.data.workGroupList.push({id:'g3', name:'More', departmentId:'d2'});
    open(owner);
    const dialog = auditGroupDialog(page,owner);
    dialog.onKeywordInput({detail:{value:'Two'}});
    assert.deepEqual(Array.from(dialog.data.rows, row => row.id),['g2','g3']);
    dialog.onPickerAction(event({action:'clear'}));
    assert.deepEqual(Array.from(dialog.data.selected),['g1']);
    dialog.onPickerAction(event({action:'all'}));
    assert.deepEqual(Array.from(dialog.data.selected),['g1','g2','g3']);
    dialog.cancelSelection();
    page.closeAuditMultiPicker(dialog.events.at(-1));
    assert.equal(form(owner).specificWorkGroupId,'g1,g2');
    const again = auditGroupDialog(page,owner);
    assert.equal(again.data.query,'');
    assert.deepEqual(Array.from(again.data.selected),['g1','g2']);
    again.onKeywordInput({detail:{value:'Two'}});
    again.onPickerAction(event({action:'all'}));
    again.confirmSelection();
    page.confirmAuditMultiPicker(again.events.at(-1));
    assert.equal(form(owner).specificWorkGroupId,'g1,g2,g3');
  });

  test(owner+'：恢复指定部门后只保留仍属于该范围的组，取消重开恢复原稿', () => {
    const {page,open,form} = auditTwoConditions();
    open(owner);
    page['open'+owner+'ConditionPicker'](event({target:'specificDepartmentId'}));
    page.confirmAuditMultiPicker({detail:{ids:['d1']}});
    const change = value => page[owner==='Step'?'onConditionScopeChange':'onStarterConditionScopeChange']({
      ...event({field:'departmentScope'}), detail:{value}
    });
    change(0);
    const dialog = auditGroupDialog(page,owner);
    dialog.selectAll();
    dialog.confirm();
    page.confirmAuditMultiPicker(dialog.events.at(-1));
    assert.equal(form(owner).specificWorkGroupId,'g1,g2');
    change(1);
    assert.equal(form(owner).specificDepartmentId,'d1');
    assert.equal(form(owner).specificWorkGroupId,'g1');
    assert.deepEqual(Array.from(form(owner).selectedGroups,g=>g.departmentName),['One']);
    page['close'+owner+'ConditionEditor']();
    open(owner);
    assert.equal(form(owner).specificDepartmentId,'d1,d2');
    assert.equal(form(owner).specificWorkGroupId,'g1,g2');
  });

  test(owner+'：关闭外层同时关闭内层，迟到的清空和取消不能操作另一条件', () => {
    const {page,open,form} = auditTwoConditions();
    const next = owner === 'Step' ? 'Starter' : 'Step';
    open(owner);
    const old = auditGroupDialog(page,owner);
    old.clear();
    old.confirm();
    const obsolete = old.events.at(-1);
    page['close'+owner+'ConditionEditor']();
    assert.equal(page.data.auditMultiPickerVisible,false);
    open(next);
    const current = auditGroupDialog(page,next);
    page.confirmAuditMultiPicker(obsolete);
    assert.equal(form(next).specificWorkGroupId,'g1,g2');
    assert.equal(page.data.auditMultiPickerVisible,true);
    old.cancel();
    page.closeAuditMultiPicker(old.events.at(-1));
    assert.equal(page.data.auditMultiPickerVisible,true);
    current.confirm();
    page.confirmAuditMultiPicker(current.events.at(-1));
    assert.equal(page.data.auditMultiPickerVisible,false);
    assert.equal(form(next).specificWorkGroupId,'g1,g2');
  });

  test(owner+'：已关闭的岗位选择器不能清空重开后的有效岗位', () => {
    const {page,open,form} = auditTwoConditions();
    open(owner);
    page[owner==='Step'?'onConditionTypeChange':'onStarterConditionTypeChange']({detail:{value:'1'}});
    const pick = () => page['open'+owner+'ConditionPicker'](people);
    pick();
    const previous = event({auditOpen:page.data.auditPickerRevision});
    page.confirmAuditAssignmentPicker({...previous,detail:{keys:['a2','a1']}});
    pick();
    page.confirmAuditAssignmentPicker({...previous,detail:{keys:[]}});
    assert.equal(form(owner).assignmentIds,'a2,a1');
    assert.equal(page.data.auditAssignmentPickerVisible,true);
    page['close'+owner+'ConditionEditor']();
    assert.equal(page.data.auditAssignmentPickerVisible,false);
  });
}

test('步骤窗口标题关闭后，不残留条件编辑状态，也不接收关闭前的性质确认', async () => {
  const {page,open,form} = auditTwoConditions();
  open('Step');
  let finish;
  page._confirmAuditNature = () => new Promise(resolve => {finish=resolve;});
  form('Step').specificIdentityId = 'i1';
  form('Step').identityScope = 'specific';
  const confirmation = page.confirmStepCondition();
  page.closeAuditTemplateStepEditor();
  const before = page.data.auditStepConditionEditorVisible;
  finish(true);
  await confirmation;
  assert.equal(before,false);
  assert.equal(page.data.auditTemplateStepForm.conditions[0].identityScope,'all');
});
for (const owner of ['Step','Starter']) {
  test(owner+'：目录重读后重新打开同一字段，旧选择器迟到的清空不动新选择', async () => {
    const {page,open,form} = auditTwoConditions();
    open(owner);
    const old = auditGroupDialog(page,owner);
    old.clear();
    old.confirmSelection();
    page.data.loadingMap = {};
    page.data.actionCapabilities = {'audit.templateCandidates.read':true};
    const {departmentList,identityList,auditNatureList} = page.data;
    page.callCloud = async () => ({status:'success',data:{departments:departmentList,identities:identityList,
      workGroups:[{id:'g1',departmentId:'d1',name:'New'},{id:'g2',departmentId:'d2',name:'Other'}],
      natures:auditNatureList,people:[]}});
    await page.loadAuditEditorData();
    assert.equal(page.data.auditMultiPickerVisible,false);
    const current = auditGroupDialog(page,owner);
    page.confirmAuditMultiPicker(old.events.at(-1));
    assert.equal(form(owner).specificWorkGroupId,'g1,g2');
    assert.deepEqual(Array.from(form(owner).selectedGroups,row=>row.name),['New','Other']);
    assert.equal(page.data.auditMultiPickerVisible,true);
    current.cancel();
    page.closeAuditMultiPicker(current.events.at(-1));
    assert.equal(page.data.auditMultiPickerVisible,false);
  });
}

test('审批条件的岗位与范围组件均标识本次打开，工作组批量动作仅应用于搜索结果', () => {
  const source = fs.readFileSync(path.resolve(__dirname,'../../miniprogram/subpackages/scoring/pages/admin/adminWorkbenchContent.wxml'),'utf8');
  for (const field of ['auditAssignmentPickerVisible','auditMultiPickerVisible']) {
    const picker = source.split('\n').find(row=>row.includes('visible="{{'+field+'}}"'));
    assert.ok(picker.includes('data-audit-open="{{auditPickerRevision}}"'));
    if (field === 'auditMultiPickerVisible') assert.ok(picker.includes('filtered-bulk="{{true}}"'));
  }
});
