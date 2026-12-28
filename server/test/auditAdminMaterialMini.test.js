'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { test } = require('node:test');
const { createRequire } = require('node:module');

function mount() {
  const root = path.resolve(__dirname, '../../miniprogram/subpackages/scoring/pages/admin');
  const source = path.join(root, 'modules/auditBehavior.js');
  const local = createRequire(source);
  const notices = [], calls = [], writes = [], reads = [], picks = [];
  const state = { role: 'a', answer: () => ({ status: 'success', files: [], submissionId: 'a', verifyByFileHash: 'file' }) };
  const wx = { getFileSystemManager: () => ({ readFile: options => reads.push(options) }) };
  const session = {
    beginRequest(owner, key) {
      const channels = owner.channels || (owner.channels = {});
      return (channels[key] = { key, role: state.role });
    },
    isRequestCurrent(owner, request) {
      return request.role === state.role && owner.channels[request.key] === request;
    },
    invalidateRequests(owner) { owner.channels = {}; }
  };
  const context = {
    wx, module: { exports: {} }, Behavior: value => value, require(id) {
      if (id.endsWith('/orgSession')) return session;
      if (id.endsWith('/fileIO')) return { inputFile: options => picks.push(options) };
      if (id.endsWith('/actionFeedback')) return value => notices.push(value);
      if (id.endsWith('/adminUtils')) return { showShortToast: value => notices.push(value), getErrorText: () => 'rejected' };
      return local(id);
    }
  };
  vm.runInNewContext(fs.readFileSync(source, 'utf8'), context, {filename: source});
  const behavior = context.module.exports;
  const page = { ...behavior.methods, data: { ...behavior.data, loadingMap: {}, verificationMode: 'file' },
    setData(delta) {
      writes.push(delta);
      for (const [key, value] of Object.entries(delta)) {
        if (key.startsWith('loadingMap.')) this.data.loadingMap[key.slice(11)] = value;
        else this.data[key] = value;
      }
    },
    setLoading(key, value) { this.data.loadingMap[key] = value; },
    async callCloud(name, body) { calls.push({ name, body }); return state.answer(name, body); }
  };
  const file = { tempFilePaths: ['/local'], tempFiles: [{ path: '/local', name: 'file.pdf', size: 1050000 }] };
  const pick = () => picks.at(-1).success(file);
  return { page, notices, calls, writes, reads, picks, wx, state, pick, hide: () => session.invalidateRequests(page) };
}

test('管理员原生选文件临时隐藏工作台后正常读取，文件只在内存和原验签请求中传递', async () => {
  const { page, hide, pick, reads, calls, writes, state } = mount();
  page.chooseVerifyFile();
  hide();
  pick();
  assert.equal(reads.length, 1);
  assert.equal(page.data.verificationFileReading, true);
  await page.verifySubmissionChain();
  assert.equal(calls.length, 0);
  const content = 'A'.repeat(1400000);
  reads[0].success({ data: content });
  assert.equal(page.data.verificationFileName, 'file.pdf');
  assert.ok(writes.every(delta => JSON.stringify(delta).length < 1024));
  await page.verifySubmissionChain();
  assert.equal(calls[0].body.fileBase64, content);
  assert.ok(page.data.verificationResult);
  state.answer = () => ({ status: 'forbidden' });
  await page.selectVerificationMatch({ detail: { submissionId: 'b' } });
  assert.equal(calls[1].body.fileBase64, content);
  assert.equal(page.data.verificationResult, null);
});

test('验签拒绝、文件切换、同步读取异常、切角色和旧结果均不污染新选择', async () => {
  const { page, pick, reads, picks, notices, wx, state } = mount();
  page.data.authorizationEnforced = true;
  page.data.actionCapabilities = {};
  page.chooseVerifyFile();
  assert.equal(picks.length, 0);
  assert.equal(notices[0], 'forbidden');
  page.data.actionCapabilities['audit.verification.verify'] = true;
  page.chooseVerifyFile(); pick();
  page.onVerificationModeChange({ detail: { value: 0 } });
  reads[0].success({ data: 'late' });
  assert.equal(page.data.verificationFileName, '');
  page.onVerificationModeChange({ detail: { value: 1 } });
  page.chooseVerifyFile();
  state.role = 'new';
  pick();
  assert.equal(reads.length, 1);
  wx.getFileSystemManager = () => { throw new Error('offline'); };
  page.chooseVerifyFile(); pick();
  assert.equal(page.data.verificationFileReading, false);
  assert.equal(notices.length, 2);
  page.onVerificationModeChange({ detail: { value: 0 } });
  page.onVerificationInputNumber({ detail: { value: 'old' } });
  let finish;
  state.answer = () => new Promise(resolve => { finish = resolve; });
  const pending = page.verifySubmissionChain();
  page.onVerificationInputNumber({ detail: { value: 'fresh' } });
  finish({ status: 'success', files: [] });
  await pending;
  assert.equal(page.data.verificationResult, null);
  assert.equal(page.data.loadingMap.verifyChain, false);
});

test('清空文件选择所有者后不处理已销毁工作台的原生返回', () => {
  const { page, pick, reads } = mount();
  const file = path.resolve(__dirname, '../../miniprogram/subpackages/scoring/pages/admin/adminWorkbenchBehavior.js');
  const text = fs.readFileSync(file, 'utf8');
  const start = text.indexOf('  workbenchUnload() {');
  const unload = vm.runInNewContext('({' + text.slice(start, text.indexOf('\n  },', start) + 5) + '})',
    { orgSession: { invalidateRequests() {} } }).workbenchUnload;
  page.unbindDialogKeyboard = page.releaseDialogScrollLock = page.clearPermissionCheckGuard = () => {};
  page.chooseVerifyFile(); unload.call(page); pick();
  page.chooseStampImage(); unload.call(page); pick();
  assert.equal(reads.length, 0);
  assert.equal(page._verificationFileBase64, '');
  assert.equal(page._stampImageData, '');
});

test('印章选择、读取和转码只能写回原编辑对象，取消重建或换角色时不覆盖新印章', async () => {
  const png = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAAB';
  const { page, hide, wx, pick, reads, notices, state, calls } = mount();
  const edit = () => page.editStamp({ currentTarget: { dataset: { id: 'old' } } });
  page.data.stamps = [{ id: 'old', name: 'existing', imageData: 'historical' }];
  page.chooseStampImage(); edit(); pick();
  assert.equal(reads.length, 0);
  page.chooseStampImage(); pick(); page.startCreateStamp();
  reads[0].success({ data: png });
  assert.equal(page._stampImageData, '');
  assert.equal(page.data.stampImageReading, false);
  let conversion;
  wx.compressImage = value => { conversion = value; };
  page.chooseStampImage(); pick(); reads[1].success({ data: 'bm90LXBuZw==' });
  edit();
  conversion.success({ tempFilePath: '/converted' });
  assert.equal(reads.length, 2);
  assert.equal(page._stampImageData, 'historical');
  page.chooseStampImage(); hide(); pick(); reads[2].success({ data: png });
  assert.equal(page._stampImageData, 'data:image/png;base64,' + png);
  const stored = page._stampImageData;
  page.chooseStampImage(); pick(); state.role = 'b'; reads[3].fail();
  assert.equal(page._stampImageData, stored);
  assert.equal(notices.length, 0);
  edit();
  wx.getFileSystemManager = () => { throw new Error('offline'); };
  page.chooseStampImage(); pick();
  assert.equal(page.data.stampImageReading, false);
  assert.equal(notices.length, 1);
  assert.equal(page._stampImageData, 'historical');
  assert.equal(calls.length, 0);
});
