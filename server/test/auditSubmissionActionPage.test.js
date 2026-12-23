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
  assert.equal(calls[0].name, 'resubmitAudit');
  assert.equal(calls[0].data.submissionId, 'submission');
  assert.equal(calls[1], 'reload');
  await allowed.withdraw();
  await modal.success({ confirm: false });
  assert.equal(calls.length, 2);
  await modal.success({ confirm: true });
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
})().catch(error => { console.error(error); process.exitCode = 1; });
