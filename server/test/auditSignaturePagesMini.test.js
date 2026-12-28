'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { test } = require('node:test');
const { createRequire } = require('node:module');
const root = path.resolve(__dirname, '../../miniprogram');
const pageFile = name => path.join(root, 'subpackages/audit/pages', name, name);

function mount(name, options = {}) {
  const file = pageFile(name) + '.js';
  const local = createRequire(file);
  const calls = [], notices = [], writes = [], channels = new Map();
  let generation = 0, definition, handoff;
  const session = {
    getSnapshot: () => options.loggedOut ? {} : { orgId: 'org', contextId: options.position || 'position', token: 'test', role: 'user' },
    isCurrent(snapshot) {
      const current = session.getSnapshot();
      return snapshot.token === current.token && snapshot.contextId === current.contextId;
    },
    consume(page) {
      const previous = page._activeOrgSnapshot;
      const snapshot = session.getSnapshot();
      page._activeOrgSnapshot = snapshot;
      return { changed: !!options.changed || !!previous && !session.isCurrent(previous), snapshot };
    },
    beginRequest(page, id) { const key = { id, generation, snapshot: session.getSnapshot() }; channels.set(id, key); return key; },
    isRequestCurrent(page, key) { return session.isCurrent(key.snapshot) && key.generation === generation && channels.get(key.id) === key; },
    invalidateRequests() { generation++; }
  };
  vm.runInNewContext(fs.readFileSync(file, 'utf8'), {
    Page(value) { definition = value; },
    wx: { nextTick: fn => Promise.resolve().then(fn), getFileSystemManager: () => ({ readFile: options.read }), navigateBack: options.back },
    getCurrentPages: () => options.stack,
    require(id) {
      if (id.endsWith('/orgSession')) return session;
      if (id.endsWith('/appToast')) return { showModal: options.modal };
      if (id.endsWith('/api')) return {
        async callFunction(req) { calls.push(req); return options.answer(req); },
        getErrorText: local(id).getErrorText, showShortToast: value => notices.push(value)
      };
      if (id.endsWith('/fileIO')) return { inputFile: config => config.success({ tempFiles: [options.file] }) };
      if (id.endsWith('/trustedNavigation')) return { navigateToTrustedRoute() {}, reLaunchTrustedRoute: options.launch };
      if (id.endsWith('/auditSigningDrafts')) return {
        store: { bind() {}, open: () => ({ files: {} }) }, setHandoff(value) { handoff = value; }
      };
      return local(id);
    }
  }, { filename: file });
  const page = { ...definition, data: { ...definition.data },
    setData(value, done) { writes.push(value); Object.assign(this.data, value); if (done) done(); }
  };
  return { page, calls, notices, writes, transfer: () => handoff };
}

test('申请详情只在读取成功后区分签名与空列表，失败可重试，关闭时丢弃迟到响应', async () => {
  let release;
  const options = { answer: () => new Promise(resolve => { release = resolve; }) };
  const { page, notices } = mount('submissionDetail', options);
  const open = fileId => page.addSignatureForFile({ currentTarget: { dataset: { fileId, fileName: fileId } } });
  const first = open('a');
  assert.equal(page.data.sigSourceLoading, true);
  page.closeSigSourcePicker();
  options.answer = () => ({ status: 'success', signatures: [] });
  await open('b');
  release({ status: 'forbidden' });
  await first;
  assert.equal(notices.length, 0);
  assert.equal(page.data.sigSourceLoading, false);
  assert.equal(page.data.sigSourceError, '');
  assert.equal(page.data.mySignatures.length, 0);
  for (const response of [{ status: 'forbidden' }, { status: 'success' },
    { status: 'success', signatures: [null] }, { status: 'success', signatures: [{ id: 'a' }, { id: 'a' }] }]) {
    options.answer = () => response;
    await page.loadMySignatures();
    assert.ok(page.data.sigSourceError);
    assert.equal(page.data.sigSourceError, notices.at(-1));
    assert.equal(page.data.mySignatures.length, 0);
  }
  options.answer = () => ({ status: 'success', signatures: [{ id: 'new', imageData: 'stored' }] });
  await page.loadMySignatures();
  assert.equal(page.data.sigSourceError, '');
  let material;
  page.signingMaterials = () => [];
  page.setSigningMaterials = (rows, patch) => { material = rows[0]; page.setData(patch); };
  page._computeSigPosText = () => '';
  page.updateApprovalWarning = () => {};
  page._openPlacementForIdx = () => {};
  const select = sigId => page.onSelectSavedSignature({ currentTarget: { dataset: { sigId, sigImage: 'stale' } } });
  options.position = 'other';
  select('new');
  assert.equal(material, undefined);
  await open('c');
  select('gone');
  assert.equal(material, undefined);
  select('new');
  assert.equal(material.fileId, 'c');
  assert.equal(material.imageData, 'stored');
  assert.equal(page.data.sigSourcePickerVisible, false);
  assert.equal(page.data.mySignatures.length, 0);
});

test('签名读取拒绝、网络异常和返回缺项均不当成成功的空列表，重试可恢复', async () => {
  const options = { answer: () => ({ status: 'success', signatures: [{ id: 'one' }] }) };
  const { page, notices } = mount('signatureManager', options);
  await page.loadSignatures();
  assert.equal(page.data.hasSignatures, true);
  for (const answer of [() => ({ status: 'forbidden' }), () => { throw new Error('offline'); }, () => ({ status: 'success' })]) {
    options.answer = answer;
    await page.loadSignatures();
    assert.ok(page.data.loadError);
    assert.equal(page.data.loading, false);
    assert.equal(page.data.hasSignatures, false);
    assert.equal(notices.at(-1), page.data.loadError);
  }
  options.answer = () => ({ status: 'success', signatures: [] });
  await page.loadSignatures();
  assert.equal(page.data.loadError, '');
  const view = fs.readFileSync(pageFile('signatureManager') + '.wxml', 'utf8');
  assert.ok(view.includes('wx:elif="{{loadError}}"') && view.includes('bindtap="loadSignatures"'));
});

test('离开签名页后不弹出旧请求的失败提示', async () => {
  let reject;
  const { page, notices } = mount('signatureManager', { answer: () => new Promise((resolve, fail) => { reject = fail; }) });
  const work = page.loadSignatures();
  if (page.onHide) page.onHide();
  reject(new Error('offline'));
  await work;
  assert.equal(notices.length, 0);
});

test('取消新建或编辑不留空预览，取消重写保留原图，确认保存后读取同一签名', async () => {
  let stored = { id: 'a', name: 'example', imageData: 'old' };
  const { page, transfer, calls } = mount('signatureManager', {
    answer(req) {
      if (req.name === 'saveSignature') stored = { ...req.data };
      else assert.equal(req.name, 'listMySignatures');
      return { status: 'success', signatures: [stored] };
    }
  });
  page.startCreate();
  assert.equal(page.data.creating, false);
  page.data.signatures = [stored];
  page.editSignature({ currentTarget: { dataset: { id: 'a' } } });
  assert.equal(page.data.creating, false);
  const imageData = 'data:image/png;base64,YQ==';
  transfer().confirm([{ imageData }]);
  assert.equal(page.data.creating, true);
  page.openSignatureWorkspace();
  assert.equal(page.data.signatureDrawImage, imageData);
  await page.saveDrawnSignature();
  assert.deepEqual(calls.map(req => req.name), ['saveSignature', 'listMySignatures']);
  assert.equal(page.data.signatures[0].id, 'a');
  assert.equal(page.data.signatures[0].imageData, imageData);
  assert.equal(page.data.creating, false);
});

test('签署草稿失效时只有返回，独立打开回门户，正常页面栈只退一级', () => {
  const view = fs.readFileSync(pageFile('signing') + '.wxml', 'utf8');
  assert.ok(view.includes('wx:if="{{notice && !canRetry}}" class="secondary-btn signing-return" bindtap="cancel"'));
  for (const [stack, loggedOut, expected] of [
    [[{}], false, '/subpackages/main/pages/portal/portal'],
    [[{}], true, '/subpackages/main/pages/login/login'],
    [[{}, {}], false, 1]
  ]) {
    const events = [];
    const { page } = mount('signing', { stack, loggedOut, launch: url => events.push(url), back: opts => events.push(opts.delta) });
    page.data.notice = page.data.copy.draftLost;
    page.cancel();
    page.cancel();
    assert.deepEqual(events, [expected]);
  }
});

const file = { path: '/test', name: 'F'.repeat(160) + '.pdf', size: 900000 };
test('读取文件同步异常、空内容及回调失败均结束等待，切换编号后忽略迟到的文件', () => {
  const options = { file };
  const { page, notices } = mount('verification', options);
  page.onVerifyModeChange({ detail: { value: 1 } });
  for (const read of [() => { throw new Error('read'); }, req => req.success({ data: '' }), req => req.fail()]) {
    options.read = read;
    page.chooseVerifyFile();
    assert.equal(page.data.readingFile, false);
    assert.equal(page.data.fileName, '');
  }
  assert.equal(notices.length, 3);
  let done;
  options.read = req => { done = req.success; };
  page.chooseVerifyFile();
  page.onVerifyModeChange({ detail: { value: 0 } });
  done({ data: 'late' });
  assert.equal(page.data.fileName, '');
  assert.equal(page.data.readingFile, false);
});

test('切换匹配记录沿用上传文件，内容不发到视图，权限收回后移除原结果', async () => {
  const data = 'A'.repeat(1200000);
  const options = { file, read: req => req.success({ data }),
    answer: () => ({ status: 'success', verifyByFileHash: 'file', submissionId: 'one', files: [] }) };
  const { page, calls, writes, notices } = mount('verification', options);
  page.onVerifyModeChange({ detail: { value: 1 } });
  page.chooseVerifyFile();
  assert.equal(page.data.fileName, file.name);
  assert.ok(writes.every(value => JSON.stringify(value).length < 1024));
  await page.verify();
  assert.ok(page.data.result);
  options.answer = () => ({ status: 'forbidden' });
  await page.selectVerificationMatch({ detail: { submissionId: 'two' } });
  assert.equal(calls.length, 2);
  assert.ok(calls.every(req => req.data.fileBase64 === data));
  assert.equal(page.data.result, null);
  assert.equal(notices.length, 1);
  page.onUnload();
  assert.equal(page._fileBase64, '');
});

test('签名保存时离开并重返页面，成功与结果未确认分别反馈，重复点击不重发', async () => {
  for (const beforeReturn of [true, false]) {
    for (const saved of [true, false]) {
      let finish;
      const options = {
        answer(req) {
          if (req.name === 'listMySignatures') return { status: 'success', signatures: [] };
          return new Promise((resolve, reject) => { finish = () => saved ? resolve({ status: 'success' }) : reject(new Error('offline')); });
        }
      };
      const { page, calls, notices } = mount('signatureManager', options);
      page.data.creating = true;
      page.data.editingSignature = { id: 'a', name: 'example' };
      page.data.signatureDrawImage = 'data:image/png;base64,YQ==';
      const pending = page.saveDrawnSignature();
      page.onHide();
      if (beforeReturn) {
        finish();
        await pending;
        assert.equal(notices.length, 0);
      }
      await page.onShow();
      if (!beforeReturn) {
        assert.equal(page.data.loading, true);
        await page.saveDrawnSignature();
        finish();
        await pending;
      }
      assert.deepEqual(calls.map(req => req.name), ['saveSignature', 'listMySignatures']);
      assert.equal(page.data.loading, false);
      assert.equal(page.data.creating, !saved);
      assert.deepEqual(notices, saved ? [] : [require('../../miniprogram/locales/zh-CN/requestFeedback').writeResultUnknown]);
    }
  }
});

test('切换工作角色后，旧签名请求不恢复原图或弹出旧消息', async () => {
  let finish;
  const options = {
    answer(req) {
      if (req.name === 'listMySignatures') return { status: 'success', signatures: [] };
      return new Promise(resolve => { finish = resolve; });
    }
  };
  const { page, notices } = mount('signatureManager', options);
  page.data.creating = true;
  page.data.editingSignature = { id: 'a', name: 'example' };
  page.data.signatureDrawImage = 'data:image/png;base64,YQ==';
  const pending = page.saveDrawnSignature();
  page.onHide();
  options.changed = true;
  await page.onShow();
  finish({ status: 'success' });
  await pending;
  assert.equal(notices.length, 0);
  assert.equal(page.data.signatureDrawImage, '');
  assert.equal(page.data.creating, false);
});

test('签名列表迅速重开，前次请求晚到不覆盖新列表，旧角色不再持有上传文件', async () => {
  let finish;
  const options = { answer: () => new Promise(resolve => { finish = resolve; }) };
  const { page } = mount('signatureManager', options);
  const pending = page.loadSignatures();
  page.onHide();
  options.answer = () => ({ status: 'success', signatures: [{ id: 'fresh' }] });
  await page.onShow();
  finish({ status: 'success', signatures: [{ id: 'stale' }] });
  await pending;
  assert.equal(page.data.signatures[0].id, 'fresh');
  const verification = mount('verification', { changed: true, file, read: req => req.success({ data: 'AAAA' }) }).page;
  verification.onVerifyModeChange({ detail: { value: 1 } });
  verification.chooseVerifyFile();
  assert.equal(verification._fileBase64, 'AAAA');
  verification.onShow();
  assert.equal(verification._fileBase64, '');
  assert.equal(verification.data.fileName, '');
});

test('未登录直达签名管理或验签仅回登录，清理旧内容，不选择或上传文件', async () => {
  for (const name of ['signatureManager', 'verification']) {
    const launched = [];
    let reads = 0;
    const { page, calls } = mount(name, { loggedOut: true, launch: route => launched.push(route), file, read() { reads++; } });
    if (name === 'signatureManager') page.data.signatures = [{ id: 'old' }];
    else { page._fileBase64 = 'old'; page.data.result = { id: 'old' }; }
    await page.onShow();
    if (name === 'signatureManager') {
      assert.equal(page.data.signatures.length, 0);
      await page.loadSignatures();
    } else {
      assert.equal(page._fileBase64, '');
      assert.equal(page.data.result, null);
      page.chooseVerifyFile();
      page.data.submissionNumber = 'case';
      await page.verify();
    }
    assert.deepEqual(launched, ['/subpackages/main/pages/login/login']);
    assert.equal(reads, 0);
    assert.equal(calls.length, 0);
  }
});

test('删除确认不能跨离页生效，切换角色后的删除或默认签名结果不再提示或刷新新列表', async () => {
  const event = { currentTarget: { dataset: { id: 'old' } } };
  for (const kind of ['deleteSignature', 'setDefault']) {
    let modal, finish;
    const options = {
      modal(value) { modal = value; },
      answer(req) {
        if (req.name === 'listMySignatures') return { status: 'success', signatures: [{ id: 'fresh' }] };
        return new Promise(resolve => { finish = resolve; });
      }
    };
    const { page, calls, notices } = mount('signatureManager', options);
    page.data.signatures = [{ id: 'old' }];
    page.deleteSignature(event);
    page.onHide();
    await modal.complete({ confirm: true });
    assert.equal(calls.length, 0);
    await page.onShow();
    page.data.signatures = [{ id: 'old' }];
    const pending = kind === 'setDefault' ? page.setDefault(event)
      : (page.deleteSignature(event), modal.complete({ confirm: true }));
    page.onHide();
    options.changed = true;
    await page.onShow();
    finish({ status: 'success' });
    await pending;
    assert.equal(notices.length, 0);
    assert.equal(page.data.signatures[0].id, 'fresh');
    assert.deepEqual(calls.map(req => req.name), ['listMySignatures', kind === 'setDefault' ? 'setDefaultSignature' : kind, 'listMySignatures']);
  }
});

test('设置默认和删除签名各写入一次并回读，重复点按和已消费的确认不重发', async () => {
  const event = { currentTarget: { dataset: { id: 'one' } } };
  let modal, rows = [{ id: 'one', isDefault: false }];
  const { page, calls } = mount('signatureManager', {
    modal(value) { modal = value; },
    answer(req) {
      if (req.name === 'listMySignatures') return { status: 'success', signatures: rows };
      assert.equal(req.data.id, 'one');
      rows = req.name === 'setDefaultSignature' ? [{ id: 'one', isDefault: true }] : [];
      return { status: 'success' };
    }
  });
  page.data.signatures = rows;
  const pending = page.setDefault(event);
  await page.setDefault(event);
  await pending;
  assert.equal(page.data.signatures[0].isDefault, true);
  page.deleteSignature(event);
  await modal.complete({ confirm: true });
  await modal.complete({ confirm: true });
  assert.equal(page.data.signatures.length, 0);
  assert.deepEqual(calls.map(req => req.name), ['setDefaultSignature', 'listMySignatures', 'deleteSignature', 'listMySignatures']);
});

test('当前页面登录失效先告知再回登录，直接操作未登录时使用登录提示，清除旧签名且不写入', async () => {
  const copy = require('../../miniprogram/locales/zh-CN/requestFeedback');
  for (const active of [true, false]) {
    const dialogs = [], routes = [];
    const options = { modal: value => dialogs.push(value), launch: url => routes.push(url),
      answer: () => ({ status: 'success', signatures: [{ id: 'old' }] }) };
    const { page, calls } = mount('signatureManager', options);
    if (active) await page.onShow();
    page.data.signatureDrawImage = 'old';
    options.loggedOut = true;
    await page.saveDrawnSignature();
    page.startCreate();
    assert.equal(dialogs.length, 1);
    assert.equal(dialogs[0].content, active ? copy.sessionExpired : copy.loginRequired);
    assert.equal(dialogs[0].showCancel, false);
    assert.equal(page.data.signatureDrawImage, '');
    assert.equal(page.data.signatures.length, 0);
    assert.equal(routes.length, 0);
    await dialogs[0].complete({ confirm: true });
    await dialogs[0].complete({ confirm: true });
    assert.deepEqual(routes, ['/subpackages/main/pages/login/login']);
    assert.deepEqual(calls.map(item => item.name), active ? ['listMySignatures'] : []);
  }
});

test('角色变化只提示并重读新列表，不能保存、设默认、删除、进入旧签名板或重放旧确认', async () => {
  const copy = require('../../miniprogram/locales/zh-CN/requestFeedback');
  const event = { currentTarget: { dataset: { id: 'old' } } };
  for (const action of ['saveDrawnSignature', 'setDefault', 'deleteSignature', 'editSignature', 'confirmDelete']) {
    const dialogs = [], routes = [];
    const options = { position: 'old', modal: value => dialogs.push(value), launch: url => routes.push(url),
      answer: () => ({ status: 'success', signatures: [{ id: options.position }] }) };
    const { page, calls, transfer } = mount('signatureManager', options);
    await page.onShow();
    page.data.signatureDrawImage = 'old';
    if (action === 'confirmDelete') page.deleteSignature(event);
    options.position = 'new';
    if (action === 'confirmDelete') await dialogs.shift().complete({ confirm: true });
    else await page[action](event);
    assert.equal(dialogs.length, 1);
    assert.equal(dialogs[0].content, copy.referenceChanged);
    assert.equal(page.data.signatures.length, 0);
    assert.equal(page.data.signatureDrawImage, '');
    assert.equal(transfer(), undefined);
    await dialogs[0].complete({ confirm: true });
    assert.equal(page.data.signatures[0].id, 'new');
    assert.deepEqual(calls.map(item => item.name), ['listMySignatures', 'listMySignatures']);
    assert.equal(routes.length, 0);
  }
});

test('取消、离页后的删除确认和迟到消息均不读写、不弹第二次提示、不跳转', async () => {
  const event = { currentTarget: { dataset: { id: 'old' } } };
  for (const mode of ['cancel', 'hide', 'unload']) {
    const dialogs = [], routes = [];
    const options = { modal: value => dialogs.push(value), launch: url => routes.push(url),
      answer: () => ({ status: 'success', signatures: [{ id: 'old' }] }) };
    const { page, calls } = mount('signatureManager', options);
    await page.onShow();
    page.deleteSignature(event);
    options.loggedOut = true;
    if (mode === 'hide') page.onHide();
    await dialogs[0].complete({ confirm: mode !== 'cancel' });
    if (mode === 'unload') {
      page.onUnload();
      await dialogs[1].complete({ confirm: true });
    }
    assert.equal(dialogs.length, mode === 'unload' ? 2 : 1);
    assert.deepEqual(calls.map(item => item.name), ['listMySignatures']);
    assert.equal(routes.length, 0);
  }
});
