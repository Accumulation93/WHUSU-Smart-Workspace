'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { createRequire } = require('node:module');
const source = path.resolve(__dirname, '../../miniprogram/subpackages/audit/pages/submissionDetail/submissionDetail.js');
const ownRequire = createRequire(source);
let definition;
const calls = [];
let modal;
const issues = [];
const notices = [];
let respond = async () => ({ status: 'success' });
vm.runInNewContext(fs.readFileSync(source, 'utf8'), {
  Page(value) { definition = value; }, console, setTimeout, clearTimeout,
  wx: {
    navigateBack() { calls.push('back'); },
    redirectTo({ url }) { calls.push({ url }); },
    getFileSystemManager() {
      return { readFile({ filePath, success, fail }) {
        if (filePath === 'unreadable') return fail({ errMsg: 'not-public' });
        success({ data: filePath === 'other' ? 'YWJj' : 'JVBERi0xLjQ=' });
      } };
    }
  },
  require(name) {
    if (name.endsWith('/appToast')) return { showModal(value) { modal = value; } };
    if (name.endsWith('/actionFeedback')) return reason => issues.push(reason);
    if (name.endsWith('/orgSession')) return {
      beginRequest(owner, key) {
        if (!owner.requests) owner.requests = {};
        owner.requests[key] = { key };
        return owner.requests[key];
      },
      isRequestCurrent(owner, request) { return owner.requests[request.key] === request; }
    };
    if (name.endsWith('/api')) return {
      callFunction: async value => { calls.push(value); return respond(value); },
      showShortToast(text) { notices.push(text); },
      getErrorText: ownRequire(name).getErrorText
    };
    return ownRequire(name);
  }
}, { filename: source });

function page(allowed) {
  return { ...definition, data: { ...definition.data, canUpdateSubmission: allowed, canWithdrawSubmission: allowed,
    submissionId: 'submission', submission: { status: 'withdrawn', type: 'ad_hoc', title: 'Title' },
    files: [], steps: [], allIdentities: [{}], allDepartments: [{}] },
    setData(value) { Object.assign(this.data, value); }, ensureActiveAssignment() { return true; },
    loadDetail() { calls.push('reload'); } };
}

(async () => {
  const denied = page(false);
  denied.enterEditMode();
  await denied.resubmit();
  await denied.withdraw();
  assert.equal(denied.data.editMode, false);
  assert.equal(calls.length, 0);
  assert.equal(modal, undefined);
  assert.ok(issues.includes('forbidden'));
  const allowed = page(true);
  allowed.enterEditMode();
  assert.equal(allowed.data.editMode, true);
  await allowed.resubmit();
  assert.equal(calls.length, 0, '修改尚未保存，不能跳过编辑直接提交旧申请');
  allowed.cancelEdit();
  await allowed.resubmit();
  assert.equal(calls[0].name, 'resubmitAudit');
  assert.equal(calls[0].data.submissionId, 'submission');
  assert.equal(calls[1], 'reload');
  assert.equal(allowed.data.editMode, false);
  assert.equal(allowed.data.pendingActionRead, true);
  await allowed.resubmit();
  assert.equal(calls.length, 2);
  const active = page(true);
  active.data.submission.status = 'in_progress';
  await active.withdraw();
  const cancelled = modal;
  await cancelled.success({ confirm: false });
  await cancelled.success({ confirm: true });
  assert.equal(calls.length, 2);
  await active.withdraw();
  await Promise.all([modal.success({ confirm: true }), modal.success({ confirm: true })]);
  assert.equal(calls[2].name, 'withdrawSubmission');
  assert.equal(calls[3], 'back');
  console.log('PASS 审核页面禁止操作零请求、获准编辑重提、撤回确认取消与成功返回');

  const editor = page(true);
  notices.length = 0;
  editor.data.nextStepInfo = { allowApproverDesignation: true };
  editor.data.selectedTemplateId = 'selected';
  editor.data.templatePreviewSteps = [{ stepIndex: 1, allowApproverDesignation: true }];
  editor.data.designatedNextPersons = [{ assignmentId: 'existing' }];
  respond = async () => { throw new Error('not-public'); };
  await editor.openPersonPicker();
  await editor.openEditPersonPicker();
  await editor.openTemplateStepPersonPicker({ currentTarget: { dataset: { stepIndex: '1' } } });
  await editor.openDesignateNextPersonPicker();
  assert.equal(notices.length, 4);
  assert.equal(editor.data.personPickerVisible, false);
  assert.equal(editor.data.editPersonPickerVisible, false);
  assert.equal(editor.data.designatedNextPersons[0].assignmentId, 'existing');
  assert.ok(notices.every(text => text && !text.includes('not-public')));

  respond = async () => ({ status: 'error' });
  await editor.loadFlowTemplates();
  await editor.loadTemplatePreview('selected');
  assert.equal(notices.length, 6);
  let late;
  respond = () => new Promise(resolve => { late = resolve; });
  const request = editor.openPersonPicker();
  editor.closePersonPicker();
  late({ status: 'error' });
  await request;
  assert.equal(notices.length, 6);
  Object.assign(editor.data, { placementVisible: true, placementFileId: 'file', placementFileMime: 'image/png' });
  respond = async () => { throw new Error('not-public'); };
  await editor.loadFilePreview('file', 1);
  assert.equal(notices.length, 7, '预览和备用读取都失败时只提示一次');
  assert.equal(editor.data.placementLoading, false);
  respond = async () => ({ status: 'success', data: 'YWJj', page: 1, totalPages: 1 });
  editor._dataUrlToTempFile = async () => { throw new Error('quota'); };
  await editor.loadFilePreview('file', 1);
  assert.equal(editor.data.placementFileImage, 'data:image/png;base64,YWJj');
  assert.equal(notices.length, 7);
  console.log('PASS 审批人四种入口、模板加载、晚到响应、预览失败和恢复');
  const copy = definition.data.localeCopy;
  for (const [method, listKey, busyKey] of [
    ['uploadFiles', 'uploadedFiles', 'uploading'],
    ['uploadEditFiles', 'editNewFiles', 'editUploading']
  ]) {
    const form = page(true);
    form.data[listKey] = [{ fileName: 'previous.pdf' }];
    const ok = { path: 'valid', name: 'valid.pdf', size: 8 };
    const bad = { path: 'unreadable', name: 'error.pdf' };
    await form[method]([ok, bad, { path: 'other', name: 'type.txt' },
      { path: 'large', name: 'large.pdf', size: 10485761 }]);
    assert.equal(form.data[busyKey], false);
    assert.deepEqual(Array.from(form.data[listKey], item => item.fileName), ['previous.pdf', 'valid.pdf']);
    assert.equal(modal.title, copy.attachmentFailureTitle);
    assert.equal(modal.showCancel, false);
    assert.equal(modal.content, copy.attachmentFailure(1, 3, [
      'error.pdf\n' + copy.copy_e4882ec81b, 'type.txt\n' + copy.copy_75bca7ebb3,
      'large.pdf\n' + copy.copy_9288d54fa0
    ].join('\n\n')));
    await form[method]([bad]);
    assert.equal(modal.content, copy.attachmentFailure(0, 1, 'error.pdf\n' + copy.copy_e4882ec81b));
    modal = undefined;
    await form[method]([ok]);
    assert.equal(modal, undefined);
    assert.equal(form.data[listKey].length, 3);
  }
  console.log('PASS 新建和编辑申请保留已有附件并逐项反馈读取、格式、大小错误，允许重试');

  const reference = { status: 'success', identities: [{ id: 'i', name: 'Officer' }],
    departments: [{ id: 'b', name: 'Beta' }, { id: 'a', name: 'Alpha' }],
    workGroups: [{ id: 'a1', name: 'Group', departmentId: 'a' }, { id: 'b1', name: 'Group', departmentId: 'b' },
      { id: 'a2', name: 'Team', departmentId: 'a' }] };
  const changing = page(true);
  const pending = [];
  respond = () => new Promise(resolve => pending.push(resolve));
  const previous = changing.loadReferenceData();
  respond = async () => reference;
  await changing.loadReferenceData();
  for (const finish of pending) finish({ status: 'success', workGroups: [{ id: 'old' }] });
  await previous;
  assert.equal(changing.data.allWorkGroups[0].id, 'a1');
  changing._pageActive = false;
  respond = async () => ({ status: 'success', workGroups: [{ id: 'hidden' }] });
  await changing.loadReferenceData();
  assert.equal(changing.data.allWorkGroups[0].id, 'a1');
  assert.equal(changing._retryReferenceData, true);
  for (const editing of [false, true]) {
    const form = page(true);
    respond = async () => reference;
    await form.loadReferenceData();
    const prefix = editing ? 'editIdentityPicker' : 'identityPicker';
    const open = () => editing ? form.openEditStepEditor() : form.openAdHocStepEditor();
    const change = (key, value) => form[(editing ? 'onEditIdentity' : 'onIdentity') + key + 'Change']({ detail: { value: String(value) } });
    const confirm = () => editing ? form.confirmEditIdentityStep() : form.confirmAdHocStep();
    const steps = () => editing ? form.data.editSteps : form.data.adHocSteps;
    const groups = () => Array.from(form.data[prefix + 'WgOptions'], item => item.id);
    open();
    change('Ident', 1); change('Scope', 4);
    assert.deepEqual(groups(), ['']);
    confirm(); assert.equal(notices.pop(), copy.copy_eada426deb);
    change('Dept', 1); assert.deepEqual(groups(), ['', 'a1', 'a2']);
    change('Wg', 1); change('Dept', 1); assert.equal(form.data[prefix + 'WgIndex'], 1);
    change('Dept', 2); assert.deepEqual(groups(), ['', 'b1']);
    assert.equal(form.data[prefix + 'WgIndex'], 0);
    confirm(); assert.equal(notices.pop(), copy.copy_ec3b03ecc7);
    change('Wg', 1);
    const current = form.data.allWorkGroups;
    form.data.allWorkGroups = current.map(item => ({ ...item, departmentId: 'a' }));
    confirm(); assert.equal(notices.pop(), copy.copy_c4f6a0088b); assert.equal(steps().length, 0);
    form.data.allWorkGroups = current;
    confirm();
    assert.equal(steps().length, 1);
    assert.equal(steps()[0].scopeDepartmentId, 'b');
    assert.equal(steps()[0].scopeWorkGroupId, 'b1');
    assert.equal(steps()[0].scopeWorkGroupName, 'Group');
    open(); assert.deepEqual(groups(), ['']);
    change('Ident', 1); change('Scope', 3); change('Dept', 1);
    confirm(); assert.equal(steps()[1].scopeDepartmentId, 'a'); assert.equal(steps()[1].scopeWorkGroupId, '');
    const writes = [];
    respond = async input => {
      if (input.name === 'uploadAuditFile') return { status: 'success', fileId: 'attachment', fileToken: 'ticket' };
      writes.push(input);
      return { status: 'success', id: 'submission' };
    };
    if (editing) {
      form.setData({ editMode: true, editType: 'ad_hoc', editTitle: 'Edit', editFiles: [{ id: 'attachment' }] });
      await form.saveEdit();
      assert.equal(calls.at(-1), 'reload');
    } else {
      form.setData({ createMode: 'ad_hoc', createTitle: 'New', uploadedFiles: [{ fileName: 'a.pdf', base64: 'JVBERi0xLjQ=', mimeType: 'application/pdf' }] });
      await form.submitAudit();
      assert.ok(calls.at(-1).url.endsWith('?id=submission'));
    }
    assert.equal(writes.length, 1);
    assert.equal(writes[0].name, editing ? 'updateAuditSubmission' : 'startAdHocAudit');
    assert.deepEqual(Array.from(writes[0].data.steps, step => [step.scopeType, step.scopeDepartmentId, step.scopeWorkGroupId, step.approverIdentityId]), [
      ['specific_work_group', 'b', 'b1', 'i'], ['specific_department', 'a', '', 'i']
    ]);
    assert.equal('scopeWorkGroupName' in writes[0].data.steps[0], false);
  }
  console.log('PASS 新建与编辑审批步骤按部门筛选职能组，切换部门清空旧选择并复核同名组编号');
})().catch(error => { console.error(error); process.exitCode = 1; });
