'use strict';

const assert = require('node:assert/strict');
const { test } = require('node:test');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { createRequire } = require('node:module');

function mount(editing) {
  const source = path.resolve(__dirname, '../../miniprogram/subpackages/audit/pages/submissionDetail/submissionDetail.js');
  const local = createRequire(source);
  const picks = [], reads = [], calls = [], messages = [], writes = [];
  const state = { context: 'one' };
  const session = {
    consume: () => ({ snapshot: { token: 'signed-in' }, changed: false }),
    beginRequest(owner, key) {
      if (!owner.requests) owner.requests = {};
      return (owner.requests[key] = { key, context: state.context });
    },
    isRequestCurrent(owner, request) { return request.context === state.context && owner.requests[request.key] === request; },
    invalidateRequests(owner) { owner.requests = {}; }
  };
  const wx = { getFileSystemManager: () => ({ readFile: options => reads.push(options) }),
    redirectTo: ({ url }) => calls.push(url) };
  let definition;
  vm.runInNewContext(fs.readFileSync(source, 'utf8'), {
    wx, Page(page) { definition = page; }, clearTimeout,
    require(name) {
      if (name.endsWith('/fileIO')) return { inputFile: options => picks.push(options) };
      if (name.endsWith('/appToast')) return { showModal: value => messages.push(value) };
      if (name.endsWith('/orgSession')) return session;
      if (name.endsWith('/api')) return {
        showShortToast: value => messages.push(value),
        getErrorText: local(name).getErrorText,
        async callFunction(value) {
          calls.push(value);
          if (state.answer) return state.answer(value);
          return value.name === 'uploadAuditFile'
            ? { status: 'success', fileId: 'new', fileToken: 'file-token', fileName: value.data.fileName, mimeType: value.data.mimeType }
            : { status: 'success', id: 'saved' };
        }
      };
      return local(name);
    }
  }, { filename: source });
  const page = { ...definition, data: { ...definition.data, canUpdateSubmission: true, submissionId: 'existing',
    submission: { status: 'withdrawn', type: 'ad_hoc', title: 'Title' }, allIdentities: [{}], allDepartments: [{}],
    createTitle: 'Title', selectedTemplateId: 'template', createMode: 'template', files: [{ id: 'old' }],
    templatePreviewSteps: [{ stepIndex: 1, actionType: 'pass' }],
    steps: [{ sortOrder: 1, round: 1, actionType: 'pass', approverType: 'identity', approverIdentityId: 'staff' }] },
    setData(value) { writes.push(value); Object.assign(this.data, value); }, ensureActiveAssignment() { return true; },
    bindDialogKeyboard() {}, refreshActiveWorkContext() {}, unbindDialogKeyboard() {}, releaseDialogScrollLock() {}, loadDetail() { calls.push('reload'); } };
  if (editing) page.enterEditMode();
  const list = () => editing ? page.data.editNewFiles : page.data.uploadedFiles;
  const pick = () => picks.at(-1).success({ tempFilePaths: ['/local'], tempFiles: [{ path: '/local', name: 'file.pdf', size: 1050000 }] });
  return { page, state, calls, messages, writes, reads, list, pick };
}

const flush = () => new Promise(resolve => setImmediate(resolve));

for (const mode of ['template', 'ad_hoc']) {
  test('新申请 ' + mode + ' 从开始上传到提交结束，附件、流程、指定人和正文与点击时一致，失败后原稿可修改重试', async () => {
    const { page, state, calls, reads, messages, pick } = mount(false);
    const write = mode === 'template' ? 'startAuditSubmission' : 'startAdHocAudit';
    const event = (dataset, value) => ({ currentTarget: { dataset }, detail: { value } });
    Object.assign(page.data, {
      action: 'create', createMode: mode, createDesc: 'Memo',
      flowTemplatesState: 'ready', flowTemplates: [{ id: 'template' }, { id: 'other' }],
      templatePreviewSteps: [{ stepIndex: 1, allowApproverDesignation: true }],
      templateStepOverrides: [{ stepIndex: 1, personHrIds: ['p'], personHrNames: ['Person'],
        assignmentIds: ['a'], assignmentViews: [{ id: 'p', assignmentId: 'a' }] }],
      adHocSteps: [{ approverType: 'specific_person', approverHrId: 'p', approverAssignmentId: 'a',
        conditions: [{ conditionType: 'person', personHrIds: 'p', assignmentIds: 'a' }] }]
    });
    const files = ['first.pdf', 'second.pdf'].map(name => ({ name, path: '/' + name, size: 8 }));
    const data = ['JVBERi0xLjQ=', 'JVBERi0xLjU='];
    const reading = page.uploadFiles(files);
    for (const bytes of data) {
      reads.at(-1).success({ data: bytes });
      await flush();
    }
    await reading;
    const pending = [];
    state.answer = ({ name }) => name === write || name === 'uploadAuditFile'
      ? new Promise(resolve => pending.push(resolve)) : { status: 'invalid_params' };
    const alter = async () => {
      page.removeUploadedFile(event({ index: 0 }));
      page.removeUploadedFile(event({ index: 1 }));
      page.onTitleInput(event({}, 'Changed'));
      page.onDescInput(event({}, 'Changed'));
      page.onCreateModeChange(event({ mode: mode === 'template' ? 'ad_hoc' : 'template' }));
      if (mode === 'template') {
        page.onTemplateSelect(event({ id: 'other' }));
        page.removeTemplateStepOverridePerson(event({ stepIndex: 1, assignmentId: 'a' }));
        await page.openTemplateStepPersonPicker(event({ stepIndex: 1 }));
      } else {
        page.removeAdHocStep(event({ index: 0 }));
        page.openAdHocStepEditor();
        await page.openPersonPicker();
      }
      await page.submitAudit();
      assert.equal(page.data.loading, true);
      assert.equal(page.data.createTitle, 'Title');
      assert.equal(page.data.createDesc, 'Memo');
      assert.equal(page.data.createMode, mode);
      assert.equal(page.data.selectedTemplateId, 'template');
      assert.equal(page.data.templateStepOverrides[0].assignmentIds[0], 'a');
      assert.equal(page.data.adHocSteps.length, 1);
      assert.equal(page.data.adHocStepEditorVisible, false);
      assert.equal(page.data.personPickerVisible, false);
      assert.deepEqual(Array.from(page.data.uploadedFiles, f => f.fileName), ['first.pdf', 'second.pdf']);
    };
    page.chooseFile();
    const first = page.submitAudit();
    await alter();
    pending.shift()({ status: 'invalid_params' });
    await first;
    assert.equal(page.data.loading, false);
    assert.equal(messages.length, 1);
    pick();
    assert.equal(reads.length, 2);
    assert.equal(calls.length, 1);
    const retry = page.submitAudit();
    for (let i = 0; i < 2; i++) {
      await alter();
      assert.equal(calls.at(-1).name, 'uploadAuditFile');
      assert.equal(calls.at(-1).data.fileBase64, data[i]);
      pending.shift()({ status: 'success', fileId: 'file-' + i, fileToken: 'token-' + i, fileName: files[i].name });
      await flush();
    }
    await alter();
    assert.equal(calls.length, 4);
    assert.equal(calls.at(-1).name, write);
    const payload = calls.at(-1).data;
    assert.equal(payload.title, 'Title');
    assert.equal(payload.description, 'Memo');
    assert.deepEqual(Array.from(payload.files, f => f.fileToken), ['token-0', 'token-1']);
    if (mode === 'template') assert.equal(payload.stepOverrides[0].assignmentIds[0], 'a');
    else assert.equal(payload.steps[0].conditions[0].assignmentIds, 'a');
    pending.shift()({ status: 'invalid_params' });
    await retry;
    assert.equal(page.data.loading, false);
    assert.equal(messages.length, 2);
    page.removeUploadedFile(event({ index: 0 }));
    page.onTitleInput(event({}, 'Corrected'));
    page.onDescInput(event({}, 'Updated'));
    state.answer = null;
    await page.submitAudit();
    assert.equal(calls[4].data.fileBase64, data[1]);
    assert.equal(calls[5].data.files.length, 1);
    assert.equal(calls[5].data.title, 'Corrected');
    assert.equal(calls[5].data.description, 'Updated');
    assert.ok(calls.at(-1).endsWith('?id=saved'));
  });
}

for (const method of ['chooseFile', 'chooseImage', 'editChooseFile', 'editChooseImage']) {
  const editing = method.startsWith('edit');
  const bytes = (method.endsWith('Image') ? 'iVBOR' : 'JVBER') + 'A'.repeat(1399995);

  test(method + ' 原生选择暂时隐藏不丢文件，读取中不提交，原文只发给上传接口，编辑保留旧附件并触发刷新', async () => {
    const { page, reads, calls, writes, list, pick } = mount(editing);
    const save = () => editing ? page.saveEdit() : page.submitAudit();
    page[method]();
    page.onHide();
    pick();
    assert.equal(reads.length, 1);
    await save();
    assert.equal(calls.length, 0);
    reads[0].success({ data: bytes });
    await flush();
    assert.equal(list().length, 1);
    assert.ok(writes.every(value => JSON.stringify(value).length < 5000));
    page.onShow();
    await save();
    assert.equal(calls[0].name, 'uploadAuditFile');
    assert.equal(calls[0].data.fileBase64, bytes);
    assert.equal(calls[1].name, editing ? 'updateAuditSubmission' : 'startAuditSubmission');
    assert.equal(calls[1].data.files[0].fileToken, 'file-token');
    if (editing) {
      assert.deepEqual(Array.from(calls[1].data.retainedFileIds), ['old']);
      assert.equal(calls.at(-1), 'reload');
    } else assert.ok(calls.at(-1).endsWith('?id=saved'));
  });

  for (const reason of editing ? ['切换组织', '卸载', '取消重开'] : ['切换组织', '卸载']) {
    test(method + ' ' + reason + '后原生选择和读取的迟到结果均作废', async () => {
      for (const timing of ['pick', 'read', 'fail']) {
        const { page, state, messages, writes, reads, list, pick } = mount(editing);
        page[method]();
        if (timing !== 'pick') pick();
        if (reason === '切换组织') state.context = 'two';
        else if (reason === '卸载') page.onUnload();
        else { page.cancelEdit(); page.enterEditMode(); assert.equal(page.data.editUploading, false); }
        const count = writes.length;
        if (timing === 'pick') { pick(); assert.equal(reads.length, 0); }
        else if (timing === 'read') reads[0].success({ data: bytes });
        else reads[0].fail({});
        await flush();
        assert.equal(writes.length, count);
        assert.equal(list().length, 0);
        assert.equal(messages.length, 0);
      }
    });
  }
}
