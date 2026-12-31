'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { test } = require('node:test');

const root = path.resolve(__dirname, '../../miniprogram');
const signingRoute = 'subpackages/audit/pages/signing/signing';
test('签署草稿失效或步骤变更时只允许返回，读取失败及预览失败仍可重试', async () => {
  const file = path.join(root, signingRoute + '.js');
  const copy = require('../../shared/locales/zh-CN/auditSigning');
  const markup = fs.readFileSync(path.join(root, signingRoute + '.wxml'), 'utf8');
  assert.ok(markup.includes('wx:if="{{canRetry}}" class="secondary-btn" bindtap="retry"'));
  assert.ok(markup.includes('bindtap="cancel"'));
  const notices = [];
  let definition, handoff, detailReads = 0, answer = { status: 'error' };
  require('node:vm').runInNewContext(fs.readFileSync(file, 'utf8'), {
    Page(value) { definition = value; }, console: { warn() {} },
    require(name) {
      if (name.endsWith('/operationEvents')) return require('../../miniprogram/utils/operationEvents');
      if (name.endsWith('/auditSigning')) return copy;
      if (name.endsWith('/appToast')) return { showModal: options => notices.push(options.content) };
      if (name.endsWith('/orgSession')) return { getSnapshot() {}, consume() {}, isCurrent: () => true };
      if (name.endsWith('/auditSigningDrafts')) return { getHandoff: () => handoff };
      if (name.endsWith('/auditPreviewFiles')) return { removeExpiredPreviews: async () => {} };
      if (name.endsWith('/navigationBarMetrics')) return { getNavigationBarMetrics: () => ({ totalHeight: 60 }) };
      if (name.endsWith('/api')) return { callFunction: async () => { detailReads++; return answer; } };
      if (name.endsWith('/auditStepView')) return { signingStepCurrent: detail => detail.current };
      if (name.endsWith('/auditSigningAssets')) return { preview: async () => { throw new Error('preview'); } };
      return {};
    }
  });
  const mount = () => ({ ...definition, _alive: true, data: { ...definition.data },
    setData(values) { Object.assign(this.data, values); } });
  for (handoff of [null, { draft: { locked: true } }]) {
    const page = mount();
    page.onLoad();
    assert.equal(page.data.notice, copy.draftLost);
    assert.equal(page.data.canRetry, false);
    await page.retry();
  }
  assert.equal(detailReads, 0);
  const page = mount();
  page._handoff = handoff = { submissionId: 'submission', draft: {}, file: { id: 'file' } };
  await page.validateStep();
  assert.equal(page.data.canRetry, true);
  answer = { status: 'success', current: false };
  await page.retry();
  assert.equal(page.data.notice, copy.stale);
  assert.equal(page.data.canRetry, false);
  assert.equal(handoff.draft.locked, true);
  await page.retry();
  assert.equal(notices.at(-1), copy.stale);
  const shown = notices.length;
  page._hidden = true;
  await page.retry();
  assert.equal(notices.length, shown);
  assert.equal(detailReads, 2);
  const preview = mount();
  preview._handoff = handoff = { draft: {}, file: { id: 'file' } };
  preview._validated = true;
  await preview.loadPage(3);
  assert.equal(preview.data.notice, copy.failed);
  assert.equal(preview.data.canRetry, true);
  const requested = [];
  preview.loadPage = pageNumber => requested.push(pageNumber);
  await preview.retry();
  assert.deepEqual(requested, [3]);
  assert.equal(detailReads, 2);
  handoff = null;
  await preview.retry();
  assert.deepEqual(requested, [3]);
  assert.equal(preview.data.notice, copy.draftLost);
  assert.equal(preview.data.canRetry, false);
});

const portraitLandings = [
  'subpackages/main/pages/portal/portal',
  'subpackages/audit/pages/submissionDetail/submissionDetail',
  'subpackages/audit/pages/signatureManager/signatureManager'
];
const app = JSON.parse(fs.readFileSync(path.join(root, 'app.json'), 'utf8'));
const routes = app.pages.concat(app.subPackages.flatMap(pkg => pkg.pages.map(page => pkg.root + '/' + page)));

test('普通页面默认竖屏，只有签署工作区声明方向例外', () => {
  assert.equal(app.window.pageOrientation, 'portrait');
  assert(routes.includes(signingRoute));
  for (const route of routes) {
    const config = JSON.parse(fs.readFileSync(path.join(root, route + '.json'), 'utf8'));
    const markup = fs.readFileSync(path.join(root, route + '.wxml'), 'utf8');
    if (route === signingRoute) {
      assert.equal(config.pageOrientation, 'auto');
      assert.match(markup, /<page-meta page-orientation="{{workspaceOrientation}}"/);
    } else {
      assert.equal(config.pageOrientation ?? app.window.pageOrientation, 'portrait', route);
      const declaredOrientations = [...markup.matchAll(/\bpage-orientation\s*=\s*"([^"]+)"/g)];
      for (const [, orientation] of declaredOrientations) assert.equal(orientation, 'portrait', route);
      if (portraitLandings.includes(route)) {
        assert.equal(config.pageOrientation, 'portrait', route);
        assert.match(markup, /^<page-meta page-orientation="portrait"/, route);
      }
    }
  }
});

test('签署退出恢复竖屏，审核详情不再切换方向或启动方向计时器', () => {
  const signing = fs.readFileSync(path.join(root, signingRoute + '.js'), 'utf8');
  const detail = fs.readFileSync(path.join(root, 'subpackages/audit/pages/submissionDetail/submissionDetail.js'), 'utf8');
  assert.match(signing, /workspaceOrientation: this\._handoff\.pad === true \? 'landscape' : 'auto'/);
  assert.match(signing, /setData\(\{ workspaceOrientation: 'portrait' \}, back\)/);
  for (const source of [signing, detail]) {
    assert.doesNotMatch(source, /\b(?:entryOrientation|detailOrientation|restoreSigningOrientation|restoreEntryOrientation|_orientationRestoreTimer)\b/);
  }
});
