const copy = require('../../package-resources/locales/zh-CN/auditSigning');
const appToast = require('../../../../utils/appToast');
const common = require('../../../../locales/zh-CN/common');
const navigationCopy = require('../../../../locales/zh-CN/generated/utils/trustedNavigation');
const { reLaunchTrustedRoute } = require('../../../../utils/trustedNavigation');
const { signatureGeometry } = require('../../utils/auditSignatureGeometry');
const assets = require('../../../../utils/auditSigningAssets');
const ink = require('../../../../utils/auditInk');
const drafts = require('../../../../utils/auditSigningDrafts');
const orgSession = require('../../../../utils/orgSession');
const { callFunction, createResultError, getErrorText } = require('../../../../utils/api');
const { getNavigationBarMetrics } = require('../../../../utils/navigationBarMetrics');
const { signingStepCurrent } = require('../../utils/auditStepView');
const previewFiles = require('../../../../utils/auditPreviewFiles');

Page({
  behaviors: [require('../../../../utils/operationEvents').use('cancel centerMaterial chooseLayer closeConfirmHelp closeLayers confirm loadPage next onLoad openConfirmHelp positionMaterial previous removeLayer reorderLayer resizeMaterial retry rotateMaterial toggleLayers toggleSaveTemplate')],
  data: { copy, common, navigationTitle: copy.title, navTopPx: 0, workspaceOrientation: 'auto', fileName: '', fileImage: '', fileId: '',
    page: 1, totalPages: 1, width: 800, height: 400, pdf: false, mode: 'browse', materials: [], activeId: '', layersExpanded: false,
    loading: true, ready: false, notice: '', canRetry: false, saving: false, materialSize: 100, materialRotation: 0,
    materialX: 50, materialY: 50, activeMaterialId: '', layers: [], layerIndex: -1 },
  onLoad() {
    this._alive = true; this._scope = orgSession.getSnapshot(); this._cache = {}; this._previewPaths = [];
    // 可重建副本清理不参与打开文件；原生文件回调停滞不能挡住内存预览。
    previewFiles.removeExpiredPreviews().catch(() => {});
    orgSession.consume(this);
    this._handoff = drafts.getHandoff();
    this.setData({ navTopPx: getNavigationBarMetrics().totalHeight });
    if (!this._handoff || this._handoff.draft.locked) { this.setData({ loading: false, notice: copy.draftLost }); return; }
    this._handoff.entryLayerId = 'entry_' + ink.nextLayerOrder();
    this._saved = ink.clone(this._handoff.rollback || this._handoff.draft);
    this._fileDraft = drafts.store.file(this._handoff.draft, this._handoff.file.id);
    this.setData({ workspaceOrientation: this._handoff.pad === true ? 'landscape' : 'auto', navigationTitle: this._handoff.pad ? copy.padTitle : copy.title, fileName: this._handoff.file.fileName, fileId: this._handoff.file.id,
      allowSaveTemplate: this._handoff.allowSaveTemplate === true, saveTemplate: false, hasStep: !!this._handoff.submissionId && !this._handoff.pad,
      mode: this._handoff.mode || 'browse', activeId: this._handoff.active || '',
      pdf: this._handoff.file.mimeType === 'application/pdf' });
    this.refreshMaterials(); this.validateStep();
  },
  toggleLayers() {
    if (this.data.layersExpanded) { this.closeLayers(); return; }
    const pad = this.selectComponent('#signingPad');
    if (pad) pad.closeTools();
    this.setData({ layersExpanded: true });
  },
  closeLayers() { this.setData({ layersExpanded: false }); },
  workspaceTools(event) {
    if (event.detail.expanded && this.data.layersExpanded) this.closeLayers();
  },
  onShow() {
    this._hidden = false;
    const state = orgSession.consume(this);
    if (state.changed || this._scope && !orgSession.isCurrent(this._scope)) {
      orgSession.invalidateRequests(this); this._request = (this._request || 0) + 1; this.cancel();
    } else if (this._waiter) this.startCanvasTimer();
  },
  onHide() { this._hidden = true; if (this._readyTimer) clearTimeout(this._readyTimer); this._readyTimer = null; },
  onResize() { this.setData({ navTopPx: getNavigationBarMetrics().totalHeight }); },
  onPageScroll() { const pad = this.selectComponent('#signingPad'); if (pad) pad.measure(); },
  onUnload() {
    this._alive = false; if (this._readyTimer) clearTimeout(this._readyTimer);
    orgSession.invalidateRequests(this);
    if (this._waiter) { this._waiter.reject(new Error('closed')); this._waiter = null; }
    if (!this._finished && this._saved && this._handoff) drafts.restore(this._handoff.draft, this._saved);
    if (this._handoff) delete this._handoff.preview;
    this._previewPaths.forEach(path => wx.getFileSystemManager().unlink({ filePath: path, fail() {} }));
  },
  refreshMaterials() {
    const materials = this._handoff.draft.materials.filter(item => item.fileId === this.data.fileId).sort((a, b) => a.layerOrder - b.layerOrder).map(item => ({
      _idx: item._idx, fileId: item.fileId, stampName: item.stampName || '', signatureType: item.signatureType,
      positionX: item.positionX, positionY: item.positionY, size: item.size, rotation: item.rotation,
      page: item.page, widthRatio: item.widthRatio == null ? null : item.widthRatio, layerOrder: item.layerOrder
    }));
    const active = materials.find(item => item._idx === this.data.activeId);
    this.setData({ materials, activeMaterialId: active ? active._idx : '',
      materialSize: active ? (active.size || 1) * 100 : 100, materialRotation: active ? active.rotation || 0 : 0,
      materialX: active ? Math.round((Number(active.positionX) || 0) * 100) : 50,
      materialY: active ? Math.round((Number(active.positionY) || 0) * 100) : 50 });
    this.refreshLayers();
  },
  refreshLayers() {
    if (!this._fileDraft || !this._fileDraft.history) return;
    const layers = ink.signingLayers(this._fileDraft.history, this._handoff.draft.materials.filter(item => item.fileId === this.data.fileId), this.data.page)
      .reverse().map(layer => ({
        id: layer.id,
        icon: layer.kind === 'draw' ? 'edit' : layer.material.signatureType === 'stamp' ? 'shield' : 'signature',
        recolorable: layer.kind === 'draw' || layer.material.signatureType === 'signature',
        name: layer.kind === 'draw' ? copy.strokeLayerName.replace('{0}', layer.number) : layer.material.stampName || (layer.material.signatureType === 'stamp' ? copy.stamp : copy.signature)
      }));
    const layerIndex = layers.findIndex(layer => layer.id === this.data.activeId);
    this.setData({ layers, layerIndex, recolorable: layerIndex >= 0 && layers[layerIndex].recolorable, layerCountText: copy.pageLayerCount.replace('{0}', layers.length) });
  },
  chooseLayer(event) {
    if (this.data.saving || !this.data.ready) return;
    this.cancelAdjustment();
    const index = Number(event.currentTarget.dataset.index);
    const layer = this.data.layers[index];
    if (layer) { this.setData({ activeId: layer.id, layerIndex: index }); this.refreshMaterials(); }
  },
  reorderLayer(event) {
    const layer = this.data.layers[this.data.layerIndex];
    if (!layer || !this.data.ready || this.data.saving) return;
    if (ink.moveLayer(this._fileDraft.history, this._handoff.draft.materials.filter(item => item.fileId === this.data.fileId), this.data.page, layer.id, Number(event.currentTarget.dataset.direction))) {
      this.setData({ activeId: layer.id }); this.refreshMaterials(); this.syncHistory();
    }
  },
  async validateStep() {
    if (!this._handoff || this._handoff !== drafts.getHandoff() || this._handoff.draft.locked) return;
    this.setData({ loading: true, notice: '', canRetry: false });
    try {
      if (!this._handoff.pad || this._handoff.submissionId) {
        const detail = await callFunction({ name: 'getSubmissionDetail', data: { submissionId: this._handoff.submissionId } });
        if (!this._alive || !orgSession.isCurrent(this._scope)) return;
        if (detail.status !== 'success') throw new Error('detail_failed');
        if (!signingStepCurrent(detail, Object.assign({}, this._handoff, { file: this._handoff.sourceFile || this._handoff.file }))) { this._handoff.draft.locked = true; this.setData({ loading: false, notice: copy.stale }); return; }
      }
      this._validated = true; await this.loadPage(this._fileDraft.currentPage);
    } catch (error) { console.warn('[audit:signing:detail]', error && error.status || 'detail_failed'); if (this._alive) this.setData({ loading: false, ready: false, notice: copy.failed, canRetry: true }); }
  },
  async loadPage(page) {
    if (!this._alive || !this._handoff || !this._validated || this._handoff.draft.locked) return;
    this._requestedPage = page;
    const request = (this._request || 0) + 1; this._request = request;
    this.setData({ loading: true, ready: false, notice: '', canRetry: false });
    let phase = 'preview_request';
    try {
      if (!this._alive || request !== this._request) return;
      let value;
      if (this._handoff.pad) value = { src: '', width: 800, height: 400, totalPages: 1 };
      else {
        // 先让用户进入可操作的清晰页面，高清派生在后台替换；长 PDF 不再卡在首次大图请求。
        const prepared = await assets.preview(this._handoff.draft, this._handoff.file, page, false, { edge: 2048 });
        const response = prepared.response;
        value = { src: prepared.src, image: prepared.image, width: response.pageWidth || prepared.image.width,
          height: response.pageHeight || prepared.image.height, totalPages: response.totalPages || 1 };
      }
      if (!this._alive || request !== this._request || !orgSession.isCurrent(this._scope)) return;
      this._fileDraft.currentPage = page;
      const previewKey = 'preview_' + request + '_' + page;
      this._handoff.preview = { key: previewKey, src: value.src, image: value.image };
      phase = 'canvas_ready';
      const shown = await new Promise((resolve, reject) => {
        this._waiter = { resolve, reject };
        this.startCanvasTimer();
        this.setData({ page, width: value.width, height: value.height, totalPages: value.totalPages, fileImage: previewKey, loading: false });
      });
      this.upgradePreview(page, request);
      return shown;
    } catch (error) { console.warn('[audit:signing:load]', phase, error && (error.errMsg || error.message) || 'load_failed'); if (this._alive && request === this._request) this.setData({ loading: false, ready: false, notice: copy.failed, canRetry: true }); }
  },
  async upgradePreview(page, request) {
    if (this._handoff.pad || !this._alive) return;
    try {
      const prepared = await assets.preview(this._handoff.draft, this._handoff.file, page, true, { edge: 4096 });
      if (!this._alive || request !== this._request || page !== this.data.page || !prepared.src) return;
      const previewKey = 'preview_high_' + request + '_' + page;
      this._handoff.preview = { key: previewKey, src: prepared.src, image: prepared.image };
      this.setData({ fileImage: previewKey });
    } catch (_) {
      // 低清页已经可以准确置入和书写；高清升级失败不把工作区变成不可用状态。
    }
  },
  startCanvasTimer() {
    if (this._readyTimer) clearTimeout(this._readyTimer);
    this._readyTimer = setTimeout(() => { this._readyTimer = null; const waiter = this._waiter; this._waiter = null; if (waiter) waiter.reject(new Error('canvas_timeout')); }, 15000);
  },
  onCanvasReady(event) {
    const dimensions = event && event.detail || {};
    this.setData({ ready: true, width: this._handoff.pad ? dimensions.width : this.data.width || dimensions.width, height: this._handoff.pad ? dimensions.height : this.data.height || dimensions.height });
    if (this._readyTimer) clearTimeout(this._readyTimer); this._readyTimer = null;
    if (this._waiter) { this._waiter.resolve(); this._waiter = null; }
    this.refreshLayers();
  },
  onCanvasError() {
    if (this._readyTimer) clearTimeout(this._readyTimer); this._readyTimer = null;
    if (this._waiter) { this._waiter.reject(new Error('canvas_failed')); this._waiter = null; }
    this.setData({ ready: false, notice: copy.failed, canRetry: true });
  },
  retry() {
    if (!this._alive || this._hidden || this.data.loading || !orgSession.isCurrent(this._scope)) return;
    if (!this.data.canRetry) {
      // 上一次点击结束时签署步骤可能已变化，迟到的重试事件只说明原因。
      if (this.data.notice) appToast.showModal({ content: this.data.notice, showCancel: false });
      return;
    }
    if (!this._handoff || this._handoff !== drafts.getHandoff() || this._handoff.draft.locked) {
      this.setData({ ready: false, notice: copy.draftLost, canRetry: false });
      return;
    }
    return this._validated ? this.loadPage(this._requestedPage) : this.validateStep();
  },
  previous() { if (!this.data.saving && this.data.page > 1) this.loadPage(this.data.page - 1); },
  next() { if (!this.data.saving && this.data.page < this.data.totalPages) this.loadPage(this.data.page + 1); },
  syncHistory() { const pad = this.selectComponent('#signingPad'); if (pad) { pad._syncHistory(); pad._render(); } },
  historyChanged() { this.refreshMaterials(); },
  workspaceProcessing(event) { this.setData({ processing: event.detail.busy }); },
  recolorMaterial(event) {
    if (this.data.saving || !this.data.ready || !orgSession.isCurrent(this._scope)) return;
    const material = this._handoff.draft.materials.find(item => item._idx === event.detail.id);
    if (!material || material.signatureType !== 'signature') return;
    ink.updateMaterial(this._fileDraft.history, this._handoff.draft.materials, material._idx, { imageData: event.detail.imageData, previewSrc: null });
    this.refreshMaterials(); this.syncHistory();
  },
  removeLayer() {
    const layer = this.data.layers[this.data.layerIndex];
    if (!layer || !this.data.ready || this.data.saving) return;
    ink.deleteLayer(this._fileDraft.history, this._handoff.draft.materials, this.data.page, layer.id);
    this.refreshMaterials(); this.syncHistory();
  },
  historyPage(event) { this.loadPage(event.detail.page); },
  workspaceMode(event) { this.cancelAdjustment(); this.setData({ mode: event.detail.mode }); },
  chooseMaterial(event) { this.setData({ activeId: event.currentTarget.dataset.id }); this.refreshMaterials(); },
  moveMaterial(event) {
    const value = event.detail, material = this._handoff.draft.materials.find(item => item._idx === value.id);
    if (!material) return; this.commitMaterial(material, { positionX: value.x, positionY: value.y, page: this.data.page }); this.refreshMaterials(); this.syncHistory();
  },
  materialGeometry(event) {
    const material = this._handoff.draft.materials.find(item => item._idx === event.detail.id);
    if (!material) return;
    if (material.widthRatio == null && event.detail.widthRatio != null) material.widthRatio = event.detail.widthRatio;
    if (event.detail.x != null) material.positionX = event.detail.x;
    if (event.detail.y != null) material.positionY = event.detail.y;
    this.refreshMaterials();
  },
  commitMaterial(material, values) {
    const pad = this.selectComponent('#signingPad'), image = pad && pad._images[pad._materialSource(material)];
    if (image) {
      const box = signatureGeometry(Object.assign({}, material, values), this.data.width, this.data.height, image.width, image.height, this.data.pdf);
      values.positionX = box.centerX / this.data.width; values.positionY = box.centerY / this.data.height;
    }
    ink.updateMaterial(this._fileDraft.history, this._handoff.draft.materials, material._idx, values);
  },
  previewSize(event) { this.previewAdjustment('size', Number(event.detail.value) / 100); },
  previewRotation(event) { this.previewAdjustment('rotation', Number(event.detail.value)); },
  previewPosition(event) {
    if (this.data.saving || !this.data.ready) return;
    const axis = event.currentTarget.dataset.axis === 'y' ? 'y' : 'x';
    const value = Number(event.detail.value) / 100;
    const material = this._handoff.draft.materials.find(item => item._idx === this.data.activeId);
    const pad = this.selectComponent('#signingPad'); if (!material || !pad) return;
    pad.previewMaterial(material._idx, axis === 'x' ? { positionX: value } : { positionY: value });
    this.setData(axis === 'x' ? { materialX: Math.round(value * 100) } : { materialY: Math.round(value * 100) });
  },
  previewAdjustment(key, value) {
    if (this.data.saving || !this.data.ready) return;
    const material = this._handoff.draft.materials.find(item => item._idx === this.data.activeId);
    const pad = this.selectComponent('#signingPad'); if (!material || !pad) return;
    const values = { [key]: value };
    if (key === 'size' && material.widthRatio != null) values.widthRatio = ink.clamp(material.widthRatio * value / (material.size || 1), 0.00000001, 1);
    pad.previewMaterial(material._idx, values);
    this.setData(key === 'size' ? { materialSize: Math.round(value * 100) } : { materialRotation: value });
  },
  cancelAdjustment() { const pad = this.selectComponent('#signingPad'); if (pad) pad.previewMaterial('', null); this.refreshMaterials(); },
  resizeMaterial(event) {
    if (this.data.saving || !this.data.ready) return;
    const material = this._handoff.draft.materials.find(item => item._idx === this.data.activeId); if (!material) return;
    const size = Number(event.detail.value) / 100;
    const values = { size };
    if (material.widthRatio != null) values.widthRatio = ink.clamp(material.widthRatio * size / (material.size || 1), 0.00000001, 1);
    this.commitMaterial(material, values); this.cancelAdjustment(); this.syncHistory();
  },
  rotateMaterial(event) {
    if (this.data.saving || !this.data.ready) return;
    const material = this._handoff.draft.materials.find(item => item._idx === this.data.activeId); if (!material) return;
    this.commitMaterial(material, { rotation: Number(event.detail.value) }); this.cancelAdjustment(); this.syncHistory();
  },
  positionMaterial(event) {
    if (this.data.saving || !this.data.ready) return;
    const axis = event.currentTarget.dataset.axis === 'y' ? 'y' : 'x';
    const material = this._handoff.draft.materials.find(item => item._idx === this.data.activeId); if (!material) return;
    this.commitMaterial(material, axis === 'x' ? { positionX: Number(event.detail.value) / 100 } : { positionY: Number(event.detail.value) / 100 });
    this.cancelAdjustment(); this.syncHistory();
  },
  centerMaterial() {
    if (this.data.saving || !this.data.ready) return;
    const material = this._handoff.draft.materials.find(item => item._idx === this.data.activeId); if (!material) return;
    this.commitMaterial(material, { positionX: 0.5, positionY: 0.5 });
    this.cancelAdjustment(); this.syncHistory();
  },
  toggleSaveTemplate() { if (!this.data.saving) this.setData({ saveTemplate: !this.data.saveTemplate }); },
  openConfirmHelp() { if (this.data.hasStep) this.setData({ confirmHelp: true }); },
  closeConfirmHelp() { this.setData({ confirmHelp: false }); },
  noop() {},
  showExportError(content) {
    if (!content || !this._alive || this._hidden || !orgSession.isCurrent(this._scope)) return;
    this.setData({ exportNotice: content });
    appToast.showModal({ content, showCancel: false });
  },
  async confirm() {
    if (this.data.saving || this.data.processing) return;
    if (!this.data.ready || this.data.notice) return this.showExportError(this.data.notice || copy.failed);
    this.setData({ saving: true, exportNotice: '' });
    let savingSignature = false;
    try {
      const history = this._fileDraft.history, pages = [...new Set(history.operations.slice(0, history.cursor).map(operation => operation.page))], exports = [];
      for (const page of pages) {
        if (page !== this.data.page) await this.loadPage(page);
        if (!this.data.ready) throw new Error('preview_unavailable');
        const layers = this._handoff.pad ? [null] : ink.inkExportGroups(history, this._handoff.draft.materials.filter(item => item.fileId === this.data.fileId), page);
        for (const layer of layers) {
          const exported = await this.selectComponent('#signingPad').exportPage(layer);
          if (exported) exports.push(Object.assign({ _idx: 'ink_' + this.data.fileId + '_' + (layer ? layer.id + '_page_' + page : page), inkLayerId: layer ? layer.id : '', layerOrder: layer ? layer.order : 0, fileId: this.data.fileId, signatureType: 'signature', size: 1, rotation: 0 }, exported));
        }
      }
      if (!this._alive || !orgSession.isCurrent(this._scope) || this._handoff.draft.locked) return;
      if (this._handoff.pad && !exports.length) return this.showExportError(copy.empty);
      if (this.data.allowSaveTemplate && this.data.saveTemplate && this._templateImageSaved !== exports[0].imageData) {
        savingSignature = true;
        const result = await callFunction({ name: 'saveSignature', data: { id: '', name: copy.signature, imageData: exports[0].imageData } });
        if (result.status !== 'success') throw createResultError(result, copy.signatureSaveFailed);
        this._templateImageSaved = exports[0].imageData;
        savingSignature = false;
      }
      if (!this._alive || !orgSession.isCurrent(this._scope) || this._handoff.draft.locked) return;
      this._fileDraft.exports = exports; this._finished = true;
      const handoff = this._handoff;
      await new Promise((resolve, reject) => this.leaveWorkspace(() => {
        if (orgSession.isCurrent(this._scope) && !handoff.draft.locked && handoff.confirm) handoff.confirm(exports);
        resolve();
      }, error => { this._finished = false; reject(error); }));
    } catch (error) {
      this.showExportError(savingSignature ? getErrorText(error, copy.signatureSaveFailed)
        : error.message === 'too_large' ? copy.tooLarge : copy.exportFailed);
    }
    finally { if (this._alive) this.setData({ saving: false }); }
  },
  leaveWorkspace(success, fail) {
    this._leaving = true;
    const orientation = this.data.workspaceOrientation;
    const back = () => wx.navigateBack({
      delta: 1,
      success,
      fail: error => {
        this._leaving = false;
        if (this._alive && orientation !== 'portrait') this.setData({ workspaceOrientation: orientation });
        fail(error);
      }
    });
    // 先让原生窗口收到竖屏。普通目标页继续按自身配置显示，不再异步切回自动旋转。
    if (orientation === 'portrait') back();
    else this.setData({ workspaceOrientation: 'portrait' }, back);
  },
  cancel() {
    if (this._leaving || this.data.saving || this.data.processing) return;
    if (this.data.notice && !this.data.canRetry && typeof getCurrentPages === 'function' && getCurrentPages().length === 1) {
      // 独立打开的失效页面没有上一级，根据当前登录状态返回门户或登录页。
      this._leaving = true;
      const session = orgSession.getSnapshot();
      const target = session.token && session.role ? '/subpackages/main/pages/portal/portal' : '/subpackages/main/pages/login/login';
      reLaunchTrustedRoute(target, {
        fail: () => {
          this._leaving = false;
          if (this._alive && !this._hidden) appToast.showModal({ content: navigationCopy.copy_4becb061c6, showCancel: false });
        }
      });
      return;
    }
    if (this._saved && this._handoff) drafts.restore(this._handoff.draft, this._saved);
    this._finished = true;
    this.leaveWorkspace(undefined, () => { this._finished = false; });
  }
});
