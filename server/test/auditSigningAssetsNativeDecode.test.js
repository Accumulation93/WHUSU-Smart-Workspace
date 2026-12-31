'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { createSigningAssets } = require('../../shared/auditSigningAssets');

function fixture(options = {}) {
  const images = [], writes = [], removed = [], timers = new Map();
  let timerId = 0, calls = 0;
  const wx = {
    env: { USER_DATA_PATH: '/private' },
    createOffscreenCanvas() { return { createImage() {
      const image = { width: 1449, height: 2048 };
      Object.defineProperty(image, 'src', { set(value) {
        image.source = value; image.lateLoad = image.onload; image.lateError = image.onerror;
        const action = options.decode ? options.decode(value, images.length) : 'success';
        if (action === 'throw') throw new Error('decode_throw');
        queueMicrotask(() => {
          if (action === 'success' && image.onload) image.onload();
          if (action === 'fail' && image.onerror) image.onerror(new Error('decode_failed'));
        });
      } });
      images.push(image); return image;
    } }; },
    getFileSystemManager() { return {
      writeFile(input) { writes.push(input); if (options.writeFails) input.fail(new Error('disk_full')); else input.success(); },
      unlink(input) { removed.push(input.filePath); input.success(); }
    }; }
  };
  const context = { wx, setTimeout(fn) { const id = ++timerId; timers.set(id, fn); return id; }, clearTimeout(id) { timers.delete(id); } };
  function load(name, require) {
    const module = { exports: {} };
    vm.runInNewContext(fs.readFileSync(path.join(__dirname, '../../miniprogram/utils/', name), 'utf8'), { ...context, require, module });
    return module.exports;
  }
  const previewFiles = load('auditPreviewFiles.js');
  const assets = load('auditSigningAssets.js', name => {
    if (name === './auditPreviewFiles') return previewFiles;
    if (name === './auditSigningAssetsModel') return { createSigningAssets };
    if (name === './api') return { async callFunction() {
      calls++;
      if (options.networkFails) throw new Error('network_failed');
      return { status: options.denied ? 'forbidden' : 'success', previewMime: 'image/webp', data: 'YWJj' };
    } };
    throw new Error(name);
  });
  const draft = { files: {}, locked: false }, file = { id: 'file', fileHash: 'hash' };
  return { assets, draft, images, writes, removed, timers, calls: () => calls,
    preview: () => assets.preview(draft, file, 1, false, { edge: 2048 }) };
}
const flush = () => new Promise(resolve => setImmediate(resolve));

test('内存解码成功不写文件，复用真实资源缓存并释放回调', async () => {
  const f = fixture(); const result = await f.preview(); await flush();
  assert.equal(result.image.width, 1449); assert.equal(f.writes.length, 0);
  assert.equal(f.images[0].onload, null); assert.equal(f.images[0].onerror, null); assert.equal(f.timers.size, 0);
  assert.strictEqual((await f.preview()).image, result.image); assert.equal(f.calls(), 1);
});

test('内存失败后使用原字节本地副本，成功后立即清理且不重复联网', async () => {
  const f = fixture({ decode: value => value.startsWith('data:') ? 'fail' : 'success' });
  const result = await f.preview();
  assert.match(result.image.source, /^\/private\/audit_canvas_\d{13}_1[a-z0-9]*\.webp$/);
  assert.equal(f.writes[0].data, 'YWJj'); assert.equal(f.writes[0].encoding, 'base64');
  assert.deepEqual(f.removed, [f.writes[0].filePath]); assert.equal(f.calls(), 1);
  assert.equal(result.src, 'data:image/webp;base64,YWJj'); assert.equal(f.timers.size, 0);
});

test('内存解码超时只重试一次本地副本，晚回调不能覆盖成功结果', async () => {
  const f = fixture({ decode: value => value.startsWith('data:') ? 'wait' : 'success' });
  const pending = f.preview(); await flush();
  const late = f.images[0]; [...f.timers.values()][0]();
  const result = await pending;
  late.lateLoad(); late.lateError(new Error('late'));
  assert.strictEqual(result.image, f.images[1]); assert.equal(f.images.length, 2);
  assert.equal(f.removed.length, 1); assert.equal(f.timers.size, 0);
});

test('本地解码也失败不缓存，下一次操作可以成功', async () => {
  let fail = true;
  const f = fixture({ decode: () => fail ? 'fail' : 'success' });
  await assert.rejects(f.preview(), /decode_failed/); await flush();
  assert.equal(f.images.length, 2); assert.equal(f.removed.length, 1);
  fail = false; const result = await f.preview();
  assert.equal(result.image.width, 1449); assert.equal(f.calls(), 2); assert.equal(f.timers.size, 0);
});

test('写入失败仍尝试清理部分副本，不伪报成功', async () => {
  const f = fixture({ decode: () => 'fail', writeFails: true });
  await assert.rejects(f.preview(), /disk_full/);
  assert.equal(f.images.length, 1); assert.deepEqual(f.removed, [f.writes[0].filePath]); assert.equal(f.timers.size, 0);
});

test('非数据图片地址失败不创建本地文件', async () => {
  const f = fixture({ decode: () => 'fail' });
  await assert.rejects(f.assets.image(f.draft, '/private/original.png'), /decode_failed/);
  assert.equal(f.writes.length, 0); assert.equal(f.removed.length, 0); assert.equal(f.calls(), 0);
});

test('网络与权限失败不会进入图片兼容或重复请求', async () => {
  for (const options of [{ networkFails: true }, { denied: true }]) {
    const f = fixture(options); await assert.rejects(f.preview());
    assert.equal(f.calls(), 1); assert.equal(f.images.length, 0); assert.equal(f.writes.length, 0);
  }
});

test('同步图片错误和本地超时均释放回调与副本', async () => {
  const f = fixture({ decode: value => value.startsWith('data:') ? 'throw' : 'wait' });
  const pending = f.preview(); const rejected = assert.rejects(pending, /image_timeout/); await flush();
  assert.equal(f.images.length, 2); [...f.timers.values()][0](); await rejected;
  assert.equal(f.removed.length, 1); assert.equal(f.timers.size, 0);
  for (const image of f.images) { assert.equal(image.onload, null); assert.equal(image.onerror, null); }
});

test('真实签署页面经资源适配器兼容加载后进入可操作状态', async () => {
  const f = fixture({ decode: value => value.startsWith('data:') ? 'fail' : 'success' });
  let definition;
  vm.runInNewContext(fs.readFileSync(path.join(__dirname, '../../miniprogram/subpackages/audit/pages/signing/signing.js'), 'utf8'), {
    Page(value) { definition = value; }, console, setTimeout, clearTimeout,
    require(name) {
      if (name.endsWith('/operationEvents')) return require('../../miniprogram/utils/operationEvents');
      if (name === '../../../../utils/auditSigningAssets') return f.assets;
      if (name === '../../../../utils/orgSession') return { isCurrent: () => true };
      return {};
    }
  });
  const page = { ...definition, data: {}, _alive: true, _validated: true, _scope: {},
    _handoff: { draft: f.draft, file: { id: 'file', fileHash: 'hash' } }, _fileDraft: { currentPage: 1 },
    refreshLayers() {},
    setData(values) {
      Object.assign(this.data, values);
      if (values.fileImage && this._waiter) queueMicrotask(() => this.onCanvasReady({ detail: {
        width: this._handoff.preview.image.width, height: this._handoff.preview.image.height
      } }));
    }
  };
  await page.loadPage(1); await flush();
  assert.equal(page.data.ready, true); assert.equal(page.data.loading, false); assert.equal(page.data.notice, '');
  assert.equal(page.data.width, 1449); assert.equal(page.data.height, 2048);
  assert.equal(page._waiter, null); assert.equal(page._readyTimer, null);
  assert.equal(f.calls(), 2, '首次和高清预览各请求一次');
  assert.equal(f.writes.length, 2); assert.equal(f.removed.length, 2);
  assert(page.data.fileImage.length < 40, '视图仅传递短预览键');
});
