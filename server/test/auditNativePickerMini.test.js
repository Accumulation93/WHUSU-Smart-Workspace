'use strict';
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const { test } = require('node:test');
const vm = require('node:vm');
const { createRequire } = require('node:module');

function setup(editing) {
  const filename = path.resolve(__dirname, '../../miniprogram/subpackages/audit/pages/submissionDetail/submissionDetail.js');
  const local = createRequire(filename);
  const calls = [], notices = [];
  let definition;
  const directory = {
    status: 'success',
    departments: [{id:'d1',name:'Alpha'}, {id:'d2',name:'Beta'}, {id:'d3', name:'Empty'}],
    workGroups: [{id:'g1',name:'Group',departmentId:'d1'}, {id:'g2',name:'Group',departmentId:'d2'}],
    identities: [{id:'i1',name:'Officer'}, {id:'i2',name:'Member'}],
    approvers: [{id:'p', name:'Name', eligibleAssignments: [
      {assignmentId:'a1', assignmentLabel:'Alpha Office', departmentId:'d1', department:'Alpha', workGroupId:'g1', workGroup:'Group'},
      {assignmentId:'a2', assignmentLabel:'Beta Office', departmentId:'d2', department:'Beta', workGroupId:'g2', workGroup:'Group'}
    ]}]
  };
  vm.runInNewContext(fs.readFileSync(filename, 'utf8'), {
    Page(value) { definition = value; },
    wx: { redirectTo(value) { calls.push(value.url); } },
    require(name) {
      if (name.endsWith('/orgSession')) return {
        beginRequest(owner, key) { if (!owner.requests) owner.requests = {}; return owner.requests[key] = { key }; },
        isRequestCurrent(owner, request) { return owner.requests[request.key] === request; }
      };
      if (name.endsWith('/actionFeedback')) return value => notices.push(value);
      if (name.endsWith('/api')) return {
        showShortToast: value => notices.push(value), getErrorText: local(name).getErrorText,
        async callFunction(value) {
          if (value.name.startsWith('list')) return directory;
          calls.push(value);
          return { status: 'success', fileId: 'uploaded', fileToken: 'ticket', id: 'saved' };
        }
      };
      return local(name);
    }
  }, { filename });
  const page = {
    ...definition, ensureActiveAssignment() { return true; },
    setData(delta, done) {
      for (const [key, value] of Object.entries(delta)) {
        const [field, subfield] = key.split('.');
        if (subfield) this.data[field][subfield] = value;
        else this.data[field] = value;
      }
      if (done) done();
    },
    loadDetail() { calls.push('reload'); },
    data: {...definition.data, activeWorkContext: { assignmentId:'a2' }, editMode:editing,
      canUpdateSubmission: editing, submission: editing ? { id: 'existing', status: 'withdrawn' } : null,
      editType:'ad_hoc', editTitle:'Edit', editFiles:[{id:'existing'}], submissionId:'existing', createMode:'ad_hoc',
      createTitle:'New', uploadedFiles:[{fileName:'sample.pdf', mimeType:'application/pdf', base64:'JVBERi0xLjQ='}] }
  };
  const prefix = editing ? 'editIdentityPicker' : 'identityPicker';
  const open = () => editing ? page.openEditStepEditor() : page.openAdHocStepEditor();
  const cancel = () => editing ? page.closeEditStepEditor() : page.closeAdHocStepEditor();
  const change = (key, index) => page[(editing ? 'onEditIdentity' : 'onIdentity') + key + 'Change']({ detail:{value:String(index)} });
  const confirm = () => editing ? page.confirmEditIdentityStep() : page.confirmAdHocStep();
  const steps = () => editing ? page.data.editSteps : page.data.adHocSteps;
  const save = () => editing ? page.saveEdit() : page.submitAudit();
  return { page, prefix, open, cancel, change, confirm, steps, save, calls, notices, directory };
}

for (const editing of [false, true]) {
  const mode = editing ? '编辑' : '新建';
  test(mode + '必选原生字段未选择时不表示全部，切部门清旧组，取消再开不沿用草稿', async () => {
    const { page, prefix, open, cancel, change } = setup(editing);
    await page.loadReferenceData();
    const data = page.data;
    open();
    change('Scope', 4);
    assert.equal(data.identityPickerDeptOptions[0].name, data.localeCopy.copy_eada426deb);
    assert.equal(data[prefix + 'WgOptions'][0].name, data.localeCopy.copy_ec3b03ecc7);
    assert.equal(data.identityPickerIdentOptions[0], data.localeCopy.copy_d1856227b6);
    change('Dept', 1); change('Wg', 1); change('Dept', 3);
    assert.equal(data[prefix + 'WgIndex'], 0);
    assert.equal(data[prefix + 'WgOptions'].length, 1);
    cancel(); open();
    assert.equal(data[prefix + 'DeptIndex'], 0);
    assert.equal(data[prefix + 'ScopeIndex'], 0);
  });
  test(mode + '同名组切换后确认的部门、身份和职能组与保存值一致', async () => {
    const { page, open, change, confirm, steps, save, calls } = setup(editing);
    await page.loadReferenceData();
    open(); change('Scope', 4); change('Dept', 1); change('Wg', 1); change('Ident', 1);
    change('Dept', 2); change('Wg', 1); confirm();
    const rows = steps()[0].conditionView.groups[0].rows;
    const labels = require('../../miniprogram/subpackages/audit/package-resources/locales/zh-CN/auditConditions');
    assert.deepEqual(Array.from(rows.slice(-3), row => row.value), ['Beta','Officer','Group'].map(labels.approvalSpecifiedValues));
    await save();
    const result = calls.find(call => call.name === (editing ? 'updateAuditSubmission' : 'startAdHocAudit')).data.steps[0];
    assert.deepEqual([result.scopeDepartmentId, result.approverIdentityId, result.scopeWorkGroupId], ['d2','i1','g2']);
  });
  test(mode + '刷新目录移除原身份后不可用相同位置的另一身份确认', async () => {
    const { page, open, change, confirm, steps, notices, directory } = setup(editing);
    await page.loadReferenceData();
    open(); change('Ident', 1);
    directory.identities.shift();
    await page.loadReferenceData();
    confirm();
    assert.equal(steps().length, 0);
    assert.ok(notices.length);
  });
  test(mode + '指定人员不预选当前岗位，同人两岗分别保存，旧岗位失效后不冒用其他岗位', async () => {
    const { page, calls, save, steps, notices } = setup(editing);
    await (editing ? page.openEditPersonPicker() : page.openPersonPicker());
    const field = editing ? 'editPersonPickerSelectedIds' : 'personPickerSelectedIds';
    assert.equal(page.data[field].length, 0);
    const choose = keys => page.applyApproverSelection({detail:{keys}}, editing);
    choose(['retired']);
    assert.equal(steps().length, 0);
    assert.ok(notices.length);
    choose(['a1','a2']);
    assert.deepEqual(Array.from(steps(), step => step.approverAssignmentId), ['a1','a2']);
    await save();
    const write = calls.find(call => call.name === (editing ? 'updateAuditSubmission' : 'startAdHocAudit'));
    assert.deepEqual(Array.from(write.data.steps, step => step.approverAssignmentId), ['a1','a2']);
  });
}

for (const editing of [false, true]) {
  test((editing ? '编辑' : '新建') + '取消按身份添加的步骤后，原步骤名不能带入指定人员及保存请求', async () => {
    const { page, open, cancel, change, steps, save, calls } = setup(editing);
    await page.loadReferenceData();
    open();
    const input = { currentTarget: { dataset: { field: 'name' } }, detail: { value: 'Discarded' } };
    if (editing) page.onEditStepFieldInput(input);
    else page.onAdHocStepField(input);
    assert.equal((editing ? page.data.editStepForm : page.data.adHocStepForm).name, 'Discarded');
    change('Scope', 4); change('Dept', 1); change('Wg', 1); change('Ident', 1);
    cancel();
    if (editing) {
      await page.openEditPersonPicker();
      page.confirmSharedEditPersonPicker({ detail: { keys: ['a2'] } });
    } else {
      await page.openPersonPicker();
      page.confirmSharedPersonPicker({ detail: { keys: ['a2'] } });
    }
    const expected = 'Name' + page.data.localeCopy.copy_c9695bb971;
    assert.equal(steps()[0].name, expected);
    assert.equal(steps()[0].approverAssignmentId, 'a2');
    await save();
    const saved = calls.find(call => call.name === (editing ? 'updateAuditSubmission' : 'startAdHocAudit'));
    assert.equal(saved.data.steps[0].name, expected);
    assert.equal(saved.data.steps[0].approverAssignmentId, 'a2');
    assert.equal(saved.data.steps[0].scopeDepartmentId, '');
    assert.equal(saved.data.steps[0].scopeWorkGroupId, '');
  });
}

function approvalPicker(page, editing) {
  const filename = path.resolve(__dirname, '../../miniprogram/subpackages/audit/package-resources/components/personnel-picker/personnel-picker.js');
  const local = createRequire(filename);
  let definition;
  vm.runInNewContext(fs.readFileSync(filename, 'utf8'), {
    Component(value) { definition = value; }, clearTimeout,
    require: local
  }, { filename });
  const field = editing ? 'editPersonPicker' : 'personPicker';
  const picker = {
    ...definition.methods,
    data: { ...definition.data },
    setData(delta) {
      for (const [key, value] of Object.entries(delta)) {
        const row = key.match(/^filteredOptions\[(\d+)\]\._selected$/);
        if (row) this.data.filteredOptions[Number(row[1])]._selected = value;
        else this.data[key] = value;
      }
    },
    triggerEvent(name, detail) {
      if (name === 'cancel') return editing ? page.closeEditPersonPicker() : page.closePersonPicker();
      if (name === 'confirm') return editing ? page.confirmSharedEditPersonPicker({ detail }) : page.confirmSharedPersonPicker({ detail });
    },
    sync() {
      const props = { visible: page.data[field + 'Visible'], loading: page.data[field + 'Loading'],
        options: editing ? page.data.allHrPersons : page.data.personPickerEligibleList, value: page.data[field + 'SelectedIds'] };
      const changed = Object.keys(props).filter(key => props[key] !== this.data[key]);
      Object.assign(this.data, props);
      for (const key of changed) {
        const observer = definition.properties[key].observer;
        if (observer) observer.call(this, props[key]);
      }
    }
  };
  picker.properties = picker.data;
  for (const [key, property] of Object.entries(definition.properties)) picker.data[key] = property.value;
  return picker;
}

for (const kind of ['create', 'edit', 'template', 'next']) {
  test(kind + ' 重新打开人员选择器时清除上一批筛选，目录刷新前不能带入原岗位', async () => {
    const editing = kind === 'edit';
    const { page, directory } = setup(editing);
    const picker = approvalPicker(page, editing);
    const roles = directory.approvers[0].eligibleAssignments;
    roles[0].identityCategory = 'Officer';
    roles[1].identityCategory = 'Member';
    const first = () => editing ? page.openEditPersonPicker() : page.openPersonPicker();
    const filter = (filter, value) => picker.onPickerFilter({currentTarget:{dataset:{filter}}, detail:{value:String(value)}});
    await first(); picker.sync();
    filter('department', picker.data.departmentOptions.indexOf('Alpha'));
    filter('workGroup', 1);
    assert.equal(picker.data.workGroup.workGroupId, 'g1');
    picker.toggleOption({ currentTarget: { dataset: { key: 'a1' } } });
    filter('department', picker.data.departmentOptions.indexOf('Beta'));
    assert.equal(picker.data.workGroupIndex, 0);
    assert.deepEqual(Array.from(picker.data.filteredOptions, item => item.selectionKey), ['a2']);
    assert.deepEqual(Array.from(picker.data.draftKeys), ['a1']);
    picker.cancelSelection(); picker.sync();
    roles.shift();
    page.data.selectedTemplateId = 'template';
    page.data.templatePreviewSteps = [{stepIndex:1, allowApproverDesignation:true}];
    page.data.nextStepInfo = {allowApproverDesignation:true};
    const pending = kind === 'template' ? page.openTemplateStepPersonPicker({currentTarget:{dataset:{stepIndex:1}}})
      : kind === 'next' ? page.openDesignateNextPersonPicker() : first();
    picker.sync();
    assert.equal(picker.data.loading, true);
    assert.equal(picker.data.draftKeys.length, 0);
    assert.equal(picker.data.departmentOptions.length, 1);
    assert.equal(picker.data.identityOptions.length, 1);
    assert.equal(picker.data.workGroupOptions.length, 1);
    await pending;
    picker.sync();
    assert.deepEqual(Array.from(picker.data.filteredOptions, row => row.selectionKey), ['a2']);
    assert.equal(picker.data.departmentOptions[1], 'Beta');
    assert.equal(picker.data.identityOptions[1], 'Member');
    assert.equal(picker.data.workGroupOptions[1].workGroupId, 'g2');
  });
}
