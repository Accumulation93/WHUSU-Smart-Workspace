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
    createTitle: 'Title', selectedTemplateId: 'template', createMode: 'template', files: [{ id: 'old' }], steps: [] },
    setData(value) { writes.push(value); Object.assign(this.data, value); }, ensureActiveAssignment() { return true; },
    bindDialogKeyboard() {}, refreshActiveWorkContext() {}, unbindDialogKeyboard() {}, releaseDialogScrollLock() {}, loadDetail() { calls.push('reload'); } };
  if (editing) page.enterEditMode();
  const list = () => editing ? page.data.editNewFiles : page.data.uploadedFiles;
  const pick = () => picks.at(-1).success({ tempFilePaths: ['/local'], tempFiles: [{ path: '/local', name: 'file.pdf', size: 1050000 }] });
  return { page, state, calls, messages, writes, reads, list, pick };
}

const flush = () => new Promise(resolve => setImmediate(resolve));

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
