const appToast = require('../../../../utils/appToast');
const copy = require('../../package-resources/locales/zh-CN/auditSigning');
const common = require('../../../../locales/zh-CN/common');
const assets = require('../../../../utils/auditSigningAssets');
const ink = require('../../../../utils/auditInk');
const drafts = require('../../../../utils/auditSigningDrafts');
const { signatureGeometry } = require('../../utils/auditSignatureGeometry');
const previewFiles = require('../../../../utils/auditPreviewFiles');
const dialogFocus = require('../../../../utils/dialogFocus');

function removePanelFrame(path) {
  if (path) wx.getFileSystemManager().unlink({ filePath: path, fail() {} });
}

// 连续画布只用于普通布局工作区，禁止放入 Portal 或祖先变换弹窗。
Component({
  behaviors: [require('../../../../utils/operationEvents').use('closeTools fit onClear onRedo onUndo recolorSelected setColor setHex setMode setPenStyle setWidth toggleCustom toggleEraser toggleTools zoomIn zoomOut'), dialogFocus.dialogFocusBehavior],
  properties: {
    initialImage: { type: String, value: '' },
    fileImage: { type: String, value: '', observer(next, previous) {
      if (this._surface) this._loadImage({ preserveCamera: Boolean(next && previous && this._background) });
    } },
    fileId: { type: String, value: '' }, page: { type: Number, value: 1 },
    documentWidth: { type: Number, value: 800 }, documentHeight: { type: Number, value: 400 },
    pdf: { type: Boolean, value: false }, initialMode: { type: String, value: 'pen' },
    activeId: { type: String, value: '', observer() { if (this._surface) this._render(); } },
    recolorable: { type: Boolean, value: false },
    overlayVisible: { type: Boolean, value: false, observer() { if (this._surface) this._syncPanelPreview(); } },
    navigationHeight: { type: Number, value: 0, observer() { this.measureAfterResize(); } },
    materials: { type: Array, value: [], observer() { if (this._surface) this._loadMaterials().catch(() => this._imageFailure()); } },
    penColor: { type: String, value: '#000000' }, penWidth: { type: Number, value: 0.5 }
  },
  data: { copy, common, mode: 'pen', color: '#000000', penStyle: 'hard', penWidth: 0.5, erasing: false, custom: false, toolsExpanded: false,
    penStyles: [{ value: 'hard', label: copy.hardPen }, { value: 'soft', label: copy.softPen }],
    widthOptions: [{ value: 0.15, label: copy.widthHairline, height: 1 },
      { value: 0.3, label: copy.widthFine, height: 2 }, { value: 0.5, label: copy.widthMedium, height: 3 },
      { value: 0.8, label: copy.widthBold, height: 5 }, { value: 1.2, label: copy.widthHeavy, height: 7 }],
    red: 0, green: 0, blue: 0, colorInput: '#000000', ready: false, notice: '', undoable: false, redoable: false },
  observers: {
    // 颜色工具只缩短浮层，画布和签名坐标保持不变。
    'dialogBodyInset.ink'(height) { this.updateColorKeyboard(height); }
  },
  lifetimes: {
    attached() {
      this._alive = true; this._queue = []; this._images = {}; this._imagePending = {}; this._imagePaths = []; this._zoom = 1; this._panX = 0; this._panY = 0;
      const handoff = drafts.getHandoff();
      this._blank = !!(handoff && handoff.pad);
      this._draft = handoff && handoff.draft; this._entryLayerId = handoff && handoff.entryLayerId;
      this._history = this.properties.fileId && handoff && handoff.file.id === this.properties.fileId
        ? drafts.store.file(handoff.draft, this.properties.fileId).history : ink.createHistory();
      this.setData({ mode: this.properties.initialMode, color: ink.normalizeColor(this.properties.penColor), penWidth: this.properties.penWidth });
      wx.nextTick(() => { if (this._alive) this._initialize(); });
    },
    detached() {
      this._alive = false; this._queue = []; this._gesture = null; this._stroke = null;
      if (this._frame != null && this._surface && this._surface.cancelAnimationFrame) this._surface.cancelAnimationFrame(this._frame);
      if (this._timer) clearTimeout(this._timer);
      this._clearResizeChecks();
      this._clearPanelPreview(false);
      this._imagePaths.forEach(path => previewFiles.removePreview(path));
    }
  },
  pageLifetimes: {
    hide() {
      this._hidden = true; this._queue = []; this._stroke = null; this._gesture = null;
      if (this._frame != null && this._surface && this._surface.cancelAnimationFrame) this._surface.cancelAnimationFrame(this._frame);
      if (this._timer) clearTimeout(this._timer);
      this._frame = null; this._timer = null;
      this._clearResizeChecks();
      this._clearPanelPreview(true);
    },
    show() { this._hidden = false; if (this._surface) { this.measure(); this._render(); } },
    resize() { this.measureAfterResize(); }
  },
  methods: {
    toggleTools() {
      if (this.data.toolsExpanded) { this.closeTools(); return; }
      this.setData({ toolsExpanded: true }, () => this._syncPanelPreview());
      this.triggerEvent('toolschange', { expanded: true });
    },
    closeTools() {
      if (!this.data.toolsExpanded) return;
      if (this.data.keyboardPanelMax) wx.hideKeyboard();
      dialogFocus.stop(this);
      this.setData({ toolsExpanded: false }, () => this._syncPanelPreview());
    },
    updateColorKeyboard(height) {
      const info = wx.getWindowInfo ? wx.getWindowInfo() : wx.getSystemInfoSync();
      const keyboardPanelMax = height && this._rect ? Math.max(80, Math.floor(info.windowHeight - height - this._rect.top - 12)) : 0;
      if (keyboardPanelMax !== this.data.keyboardPanelMax) this.setData({ keyboardPanelMax });
    },
    _initialize() {
      const query = wx.createSelectorQuery().in(this);
      query.select('#sigSurface').fields({ node: true });
      query.select('#sigInkCanvas').fields({ node: true });
      query.select('#sigExportCanvas').fields({ node: true });
      query.select('#sigViewport').fields({ size: true, rect: true });
      query.exec(rows => {
        if (!this._alive) return;
        if (!rows[0] || !rows[0].node || !rows[1] || !rows[1].node || !rows[2] || !rows[2].node || !rows[3] || !rows[3].width || !rows[3].height) { this._imageFailure(); return; }
        this._surface = rows[0].node; this._rect = rows[3]; this._layer = rows[1].node; this._export = rows[2].node;
        this._resizeSurface();
        this._ctx = this._surface.getContext('2d'); this._inkCtx = this._layer.getContext('2d'); this._loadImage();
      });
    },
    _clearResizeChecks() {
      (this._resizeChecks || []).forEach(timer => clearTimeout(timer));
      this._resizeChecks = [];
    },
    measureAfterResize() {
      if (!this._alive || this._hidden || !this._surface) return;
      this._clearResizeChecks();
      // 旋转先通知逻辑层，真实画布和顶栏可能在后续视图帧才稳定。
      this._resizeChecks = [0, 100, 320].map(delay => setTimeout(() => {
        if (this._alive && !this._hidden) this.measure();
      }, delay));
    },
    measure() {
      const query = wx.createSelectorQuery().in(this);
      query.select('#sigViewport').fields({ size: true, rect: true });
      query.exec(rows => {
        if (this._alive && this._surface && this._applyViewport(rows[0])) this._render();
      });
    },
    _panelOpen() { return this.data.toolsExpanded || this.properties.overlayVisible; },
    _syncPanelPreview() {
      if (this._panelOpen()) this._render();
      else this._clearPanelPreview(true);
    },
    _clearPanelPreview(render) {
      this._panelEpoch = (this._panelEpoch || 0) + 1;
      clearTimeout(this._panelTimer);
      clearTimeout(this._panelFallbackTimer);
      this._panelTimer = null;
      this._panelFallbackTimer = null;
      this._panelDirty = false;
      const paths = [this._panelPath, this._previousPanelPath].filter(Boolean);
      this._panelPath = null;
      this._previousPanelPath = null;
      if (render && (this.data.panelPreviewVisible || this.data.panelPreview)) {
        this.setData({ panelPreview: '', panelPreviewVisible: false, panelPreviewStale: false }, () => paths.forEach(removePanelFrame));
      } else paths.forEach(removePanelFrame);
    },
    showPanelPreview() {
      if (!this._alive || !this._panelOpen() || !this._panelPath) return;
      if (!this.data.panelPreviewVisible || this.data.panelPreviewStale) this.setData({ panelPreviewVisible: true, panelPreviewStale: false });
      clearTimeout(this._panelFallbackTimer);
      removePanelFrame(this._previousPanelPath);
      this._previousPanelPath = null;
      if (this._panelDirty) this._queuePanelPreview();
    },
    panelPreviewFailed() {
      if (!this._alive || this._hidden || !this._panelOpen()) return;
      removePanelFrame(this._panelPath);
      this._panelPath = null;
      removePanelFrame(this._previousPanelPath);
      this._previousPanelPath = null;
      this.setData({ panelPreview: '', panelPreviewVisible: true, panelPreviewStale: true });
    },
    _queuePanelPreview() {
      if (!this._panelOpen() || this._hidden || !this._alive) return;
      this._panelDirty = true;
      if (this._panelTimer || this._panelCapture || this._previousPanelPath) return;
      const epoch = this._panelEpoch;
      this._panelTimer = setTimeout(() => {
        this._panelTimer = null;
        if (!this._alive || this._hidden || epoch !== this._panelEpoch) return;
        this._panelDirty = false;
        this._panelCapture = true;
        const canvas = this._surface;
        const scale = Math.min(1, 1080 / Math.max(canvas.width, canvas.height));
        if (!this.data.panelPreviewVisible) this._panelFallbackTimer = setTimeout(() => {
          if (epoch === this._panelEpoch && !this.data.panelPreviewVisible) this.setData({ panelPreviewVisible: true, panelPreviewStale: true });
        }, 800);
        // 原生画布可能盖住普通控件。浮层打开时显示等比例帧，后台画布继续渲染。
        wx.canvasToTempFilePath({
          canvas, fileType: 'png', destWidth: Math.round(canvas.width * scale), destHeight: Math.round(canvas.height * scale),
          success: result => {
            if (!this._alive || this._hidden || !this._panelOpen() || epoch !== this._panelEpoch) {
              removePanelFrame(result.tempFilePath);
              return;
            }
            this._previousPanelPath = this._panelPath;
            this._panelPath = result.tempFilePath;
            this.setData({ panelPreview: result.tempFilePath });
          },
          fail: () => {
            if (epoch !== this._panelEpoch) return;
            if (!this.data.panelPreviewVisible) this.panelPreviewFailed();
            else if (!this.data.panelPreviewStale) this.setData({ panelPreviewStale: true });
          },
          complete: () => {
            this._panelCapture = false;
            if (this._panelDirty) this._queuePanelPreview();
          }
        }, this);
      }, this.data.panelPreviewVisible ? 80 : 0);
    },
    _applyViewport(rect) {
      if (!rect || !(rect.width > 0) || !(rect.height > 0)) return false;
      if (this._rect && (this._rect.width !== rect.width || this._rect.height !== rect.height)) {
        this._stroke = null; this._gesture = null; this._dragPreview = null; this._controlPreview = null;
      }
      // CSS 视口、像素缓冲与文件相机必须在同一次测量中同步，禁止拉伸旧缓冲。
      this._rect = rect;
      if (this.data.dialogBodyInset && this.data.dialogBodyInset.ink) this.updateColorKeyboard(this.data.dialogBodyInset.ink);
      this._resizeSurface();
      const handoff = drafts.getHandoff();
      if (handoff && handoff.pad && this.properties && handoff.file.id === this.properties.fileId) {
        const size = ink.blankPageSize(drafts.store.file(handoff.draft, this.properties.fileId), rect);
        if (this._documentWidth !== size.width || this._documentHeight !== size.height) {
          this._documentWidth = size.width; this._documentHeight = size.height;
          if (this.data.ready) this.triggerEvent('ready', size);
        }
      }
      if (this._documentWidth && this._documentHeight) this._camera = ink.fitCamera(rect.width, rect.height, this._documentWidth, this._documentHeight, this._zoom, this._panX, this._panY);
      return true;
    },
    _resizeSurface() {
      if (!this._pixelRatio) {
        const info = wx.getWindowInfo ? wx.getWindowInfo() : wx.getSystemInfoSync();
        this._pixelRatio = Math.max(1, Number(info.pixelRatio) || 1);
      }
      const size = ink.surfaceSize(this._rect.width, this._rect.height, this._pixelRatio);
      this._pixelRatio = size.ratio;
      if (this._surface.width !== size.width) this._surface.width = size.width;
      if (this._surface.height !== size.height) this._surface.height = size.height;
      if (this._layer.width !== size.width) this._layer.width = size.width;
      if (this._layer.height !== size.height) this._layer.height = size.height;
    },
    _image(src) {
      if (this._images[src]) return Promise.resolve(this._images[src]);
      if (this._imagePending[src]) return this._imagePending[src];
      const load = async () => {
        if (this._draft) { try { const image = await assets.image(this._draft, src); this._images[src] = image; return image; } catch (_) { if (!this._alive) throw new Error('closed'); } }
        const decode = source => new Promise((resolve, reject) => {
          const image = this._surface.createImage();
          image.onload = () => { if (!this._alive) { reject(new Error('closed')); return; } this._images[src] = image; resolve(image); };
          image.onerror = reject;
          try { image.src = source; } catch (error) { reject(error); }
        });
        let source = src;
        const encoded = /^data:image\/([a-zA-Z0-9.+-]+);base64,(.+)$/.exec(src || '');
        if (encoded) {
          try { return await decode(src); } catch (error) { if (!this._alive) throw error; }
          const extension = encoded[1] === 'jpeg' ? 'jpg' : encoded[1] === 'png' ? 'png' : encoded[1] === 'webp' ? 'webp' : 'img';
          source = wx.env.USER_DATA_PATH + '/audit_canvas_' + Date.now() + '_' + Math.random().toString(36).slice(2) + '.' + extension;
          await previewFiles.writePreview(source, encoded[2]);
          if (!this._alive) { wx.getFileSystemManager().unlink({ filePath: source, fail() {} }); throw new Error('closed'); }
          this._imagePaths.push(source);
        }
        return decode(source);
      };
      this._imagePending[src] = load().then(image => { delete this._imagePending[src]; return image; }, error => { delete this._imagePending[src]; throw error; });
      return this._imagePending[src];
    },
    _imageFailure() {
      if (!this._alive) return;
      this.setData({ ready: false, notice: copy.failed });
      this.triggerEvent('error');
    },
    async _loadImage(options) {
      const preserveCamera = Boolean(options && options.preserveCamera);
      const request = (this._request || 0) + 1; this._request = request;
      this.setData(preserveCamera ? { notice: '' } : { ready: false, notice: '' });
      try {
        const handoff = drafts.getHandoff(), preview = handoff && handoff.preview;
        const source = preview && preview.key === this.properties.fileImage ? preview.src : this.properties.fileImage;
        this._background = preview && preview.image || (source ? await this._image(source) : null);
        if (!this._alive || request !== this._request) return;
        const blank = handoff && handoff.pad && handoff.file.id === this.properties.fileId
          ? ink.blankPageSize(drafts.store.file(handoff.draft, this.properties.fileId), this._rect) : null;
        const width = blank ? blank.width : this.properties.documentWidth || this._background && this._background.width || 800;
        const height = blank ? blank.height : this.properties.documentHeight || this._background && this._background.height || 400;
        this._documentWidth = width; this._documentHeight = height;
        this._resizeSurface();
        if (!preserveCamera) {
          this._zoom = 1; this._panX = 0; this._panY = 0;
          await this._loadMaterials();
        }
        if (!this._alive || request !== this._request) return;
        this.setData({ ready: true }); this._syncHistory(); this._render();
        if (!preserveCamera) this.triggerEvent('ready', { width, height });
      } catch (_) {
        if (!this._alive || request !== this._request) return;
        if (preserveCamera) this._render();
        else this._imageFailure();
      }
    },
    async _loadMaterials() {
      const handoff = drafts.getHandoff();
      this._materialSources = {};
      if (handoff && handoff.file.id === this.properties.fileId) {
        handoff.draft.materials.forEach(item => { if (item.fileId === this.properties.fileId) this._materialSources[item._idx] = item.imageData || item.previewSrc; });
      }
      await Promise.all((this.properties.materials || []).map(item => this._image(this._materialSource(item))));
      if (!this._alive) return;
      (this.properties.materials || []).forEach(item => {
        if (item.widthRatio != null) return;
        const image = this._images[this._materialSource(item)];
        const widthRatio = item.signatureType === 'signature' ? ink.signatureWidthRatio(this._materialSource(item),
          { width: this._documentWidth, height: this._documentHeight, pdf: this.properties.pdf }, item.size) : null;
        const box = signatureGeometry(widthRatio === null ? item : Object.assign({}, item, { widthRatio }), this._documentWidth, this._documentHeight, image.width, image.height, this.properties.pdf);
        this.triggerEvent('geometry', { id: item._idx, widthRatio: box.width / this._documentWidth });
      });
      this._render();
    },
    previewMaterial(id, values) { this._controlPreview = values ? { id, values } : null; this._render(); },
    _materialSource(item) { return this._materialSources && this._materialSources[item._idx] || item.imageData || item.previewSrc; },
    _syncHistory() { this.setData({ undoable: this._history.cursor > 0, redoable: this._history.cursor < this._history.operations.length }); this.triggerEvent('layerschange'); },
    _render() {
      if (!this._alive || this._hidden || !this._surface || this._frame != null) return;
      const paint = () => {
        this._resizeSurface();
        const width = this._documentWidth, height = this._documentHeight;
        this._camera = ink.fitCamera(this._rect.width, this._rect.height, width, height, this._zoom, this._panX, this._panY);
        const ctx = this._ctx, camera = this._camera;
        ctx.clearRect(0, 0, this._surface.width, this._surface.height);
        ctx.save(); ctx.scale(this._pixelRatio, this._pixelRatio); ctx.translate(camera.left, camera.top); ctx.scale(camera.scale, camera.scale);
        if (this._background) ctx.drawImage(this._background, 0, 0, width, height);
        else { ctx.fillStyle = '#ffffff'; ctx.fillRect(0, 0, width, height); }
        ctx.restore();
        const layers = ink.signingLayers(this._history, this.properties.materials, this.properties.page);
        this._inkCtx.clearRect(0, 0, this._layer.width, this._layer.height);
        if (!layers.some((layer, index) => layer.kind === 'material' || index > 0 && layers[index - 1].index > layer.index)) {
          ink.renderViewportInk(this._inkCtx, this._history, this.properties.page, this._layer.width, this._layer.height, camera, this._pixelRatio, this._stroke);
          ctx.drawImage(this._layer, 0, 0); return;
        }
        layers.forEach(layer => {
          if (layer.kind === 'draw') {
            ink.renderViewportLayer(this._inkCtx, this._history, layer, this._layer.width, this._layer.height, camera, this._pixelRatio, this._stroke);
            ctx.drawImage(this._layer, 0, 0); return;
          }
          const base = this._controlPreview && this._controlPreview.id === layer.material._idx ? Object.assign({}, layer.material, this._controlPreview.values) : layer.material;
          const item = this._dragPreview && this._dragPreview.id === layer.material._idx ? Object.assign({}, base, { positionX: this._dragPreview.x, positionY: this._dragPreview.y }) : base;
          const image = this._images[this._materialSource(item)]; if (!image) return;
          const box = signatureGeometry(item, width, height, image.width, image.height, this.properties.pdf);
          if (!this._dragPreview && !this._controlPreview && item.widthRatio != null && (Math.abs(item.positionX - box.centerX / width) > 1e-8 || Math.abs(item.positionY - box.centerY / height) > 1e-8)) {
            this.triggerEvent('geometry', { id: item._idx, x: box.centerX / width, y: box.centerY / height });
          }
          ctx.save(); ctx.scale(this._pixelRatio, this._pixelRatio); ctx.translate(camera.left, camera.top); ctx.scale(camera.scale, camera.scale);
          ctx.translate(box.centerX, box.centerY); ctx.rotate((item.rotation || 0) * Math.PI / 180);
          ctx.drawImage(image, -box.width / 2, -box.height / 2, box.width, box.height);
          if (item._idx === this.properties.activeId && this.data.mode === 'move') { ctx.strokeStyle = '#2563eb'; ctx.lineWidth = 2 / camera.scale; ctx.strokeRect(-box.width / 2, -box.height / 2, box.width, box.height); }
          ctx.restore();
        });
        if (this._stroke && this._stroke.type === 'draw' && !layers.some(layer => layer.id === this._stroke.layerId)) {
          ink.renderViewportInk(this._inkCtx, ink.createHistory(), this.properties.page, this._layer.width, this._layer.height, camera, this._pixelRatio, this._stroke);
          ctx.drawImage(this._layer, 0, 0);
        }
      };
      const draw = () => {
        this._frame = null;
        if (!this._alive) return;
        paint();
        this._queuePanelPreview();
      };
      if (this._surface.requestAnimationFrame) this._frame = this._surface.requestAnimationFrame(draw);
      else { this._frame = 1; this._timer = setTimeout(() => { this._timer = null; draw(); }, 16); }
    },
    _viewportTouch(touch) {
      if (Number.isFinite(touch.clientX) && Number.isFinite(touch.clientY)) return touch;
      // 微信 CanvasTouch 的 x/y 是画布局部 CSS 坐标，仅在入口转为视口坐标。
      if (Number.isFinite(touch.x) && Number.isFinite(touch.y)) return { clientX: this._rect.left + touch.x, clientY: this._rect.top + touch.y, identifier: touch.identifier };
      return null;
    },
    _point(touch) { return ink.filePoint(Number(touch.clientX), Number(touch.clientY), this._rect, this._camera); },
    onTouchStart(event) {
      if (!this.data.ready || this._recoloring) return; this._preparing = true; this._queue = [{ type: 'start', event }];
      wx.createSelectorQuery().in(this).select('#sigViewport').fields({ size: true, rect: true }).exec(rows => {
        if (!this._alive || !this._applyViewport(rows[0])) { this._queue = []; this._preparing = false; return; } this._preparing = false;
        const queue = this._queue; this._queue = []; queue.forEach(item => this._touch(item.type, item.event));
      });
    },
    onTouchMove(event) { if (this._preparing) this._queue.push({ type: 'move', event }); else this._touch('move', event); },
    onTouchEnd(event) { if (this._preparing) this._queue.push({ type: 'end', event }); else this._touch('end', event); },
    onTouchCancel() { this._controlPreview = null; this._dragPreview = null; this._queue = []; this._preparing = false; this._stroke = null; this._gesture = null; this._render(); },
    _touch(type, event) {
      if (!this._camera || !this.data.ready || this._recoloring) return;
      const touches = (event.touches || []).map(touch => this._viewportTouch(touch)).filter(Boolean);
      const changed = (event.changedTouches || []).map(touch => this._viewportTouch(touch)).filter(Boolean);
      const touch = touches[0] || changed[0]; if (!touch) return;
      if (touches.length > 1) {
        const distance = Math.hypot(touches[0].clientX - touches[1].clientX, touches[0].clientY - touches[1].clientY);
        this._stroke = null; this._dragPreview = null;
        const midX = (touches[0].clientX + touches[1].clientX) / 2, midY = (touches[0].clientY + touches[1].clientY) / 2;
        if (!this._gesture || this._gesture.kind !== 'pinch') this._gesture = { kind: 'pinch', distance, zoom: this._zoom, midX, midY, panX: this._panX, panY: this._panY };
        else { this._zoom = ink.clamp(this._gesture.zoom * distance / Math.max(1, this._gesture.distance), 1, 16); const pan = ink.pinchPan(this._rect, this._gesture, this._zoom, midX, midY); this._panX = pan.x; this._panY = pan.y; }
        this._render(); return;
      }
      const point = this._point(touch), material = (this.properties.materials || []).find(item => item._idx === this.properties.activeId);
      if (type === 'start') {
        if (!point.inside) return;
        this._gesture = { kind: this.data.mode, x: touch.clientX, y: touch.clientY, panX: this._panX, panY: this._panY,
          offsetX: material ? point.x - material.positionX : 0, offsetY: material ? point.y - material.positionY : 0, moved: false };
        if (this.data.mode === 'pen') this._stroke = { layerId: this._entryLayerId, page: this.properties.page, type: this.data.erasing ? 'erase' : 'draw',
          color: this.data.color, penStyle: this.data.penStyle,
          width: ink.penWidthRatio(this.data.penWidth, { width: this._documentWidth, height: this._documentHeight,
            pdf: this.properties.pdf, pad: this._blank }) * (this.data.erasing ? 5 : 1), points: [{ x: point.x, y: point.y }] };
      } else if (this._gesture && this._gesture.kind !== 'pinch') {
        const g = this._gesture; g.moved = g.moved || Math.hypot(touch.clientX - g.x, touch.clientY - g.y) > 3;
        if (this._stroke) this._stroke.points.push({ x: point.x, y: point.y });
        else if (g.kind === 'browse') { this._panX = g.panX + touch.clientX - g.x; this._panY = g.panY + touch.clientY - g.y; }
        else if (g.kind === 'move' && material && (g.moved || type === 'end')) {
          const position = { id: material._idx, x: ink.clamp(point.x - (g.moved ? g.offsetX : 0), 0, 1), y: ink.clamp(point.y - (g.moved ? g.offsetY : 0), 0, 1) };
          if (type === 'end') { this._dragPreview = null; this.triggerEvent('placement', position); } else this._dragPreview = position;
        }
      }
      if (type === 'end') { if (this._stroke) ink.appendOperation(this._history, Object.assign({}, this._stroke, { layerId: this._entryLayerId })); this._stroke = null; this._gesture = null; this._syncHistory(); }
      this._render();
    },
    setMode(event) { this.onTouchCancel(); const mode = event.currentTarget.dataset.mode; this.setData({ mode }); if (mode === 'browse') this.closeTools(); this.triggerEvent('modechange', { mode }); },
    setColor(event) { this._setColor(event.currentTarget.dataset.color); },
    showPadError(content) {
      if (!this._alive || this._hidden) return;
      this.setData({ notice: content });
      appToast.showModal({ content, showCancel: false });
    },
    async recolorSelected() {
      if (this._recoloring) return;
      if (!this.data.ready) return this.showPadError(copy.failed);
      const id = this.properties.activeId;
      if (ink.recolorLayer(this._history, this._draft.materials, this.properties.page, id, this.data.color)) {
        this._syncHistory(); this._render(); return;
      }
      const material = this._draft.materials.find(item => item._idx === id);
      if (!material || material.signatureType !== 'signature') return this.showPadError(copy.signatureFailed);
      const source = this._materialSource(material), image = this._images[source];
      if (!image) return this.showPadError(copy.signatureFailed);
      this._recoloring = true; this.setData({ recoloring: true }); this.triggerEvent('processing', { busy: true });
      let temporaryPath;
      const cursor = this._history.cursor, color = this.data.color;
      try {
        const canvas = this._export; canvas.width = image.width; canvas.height = image.height;
        const context = canvas.getContext('2d'); context.clearRect(0, 0, canvas.width, canvas.height);
        context.drawImage(image, 0, 0); context.globalCompositeOperation = 'source-in';
        context.fillStyle = color; context.fillRect(0, 0, canvas.width, canvas.height);
        context.globalCompositeOperation = 'source-over';
        const path = await new Promise((resolve, reject) => wx.canvasToTempFilePath({ canvas, fileType: 'png', destWidth: canvas.width, destHeight: canvas.height, success: result => resolve(result.tempFilePath), fail: reject }, this));
        temporaryPath = path;
        let imageData = await new Promise((resolve, reject) => wx.getFileSystemManager().readFile({ filePath: path, encoding: 'base64', success: result => resolve('data:image/png;base64,' + result.data), fail: reject }));
        const millimeters = ink.signatureWidthMm(source);
        if (millimeters !== null) imageData = ink.withSignatureWidth(imageData, millimeters);
        if (imageData.length > Math.ceil(2 * 1024 * 1024 * 4 / 3) + 64) throw new Error('too_large');
        if (this._alive && !this._hidden && this._history.cursor === cursor && this._draft.materials.includes(material) && this._materialSource(material) === source) this.triggerEvent('recolor', { id, imageData });
      } catch (_) { this.showPadError(copy.exportFailed); }
      finally {
        if (temporaryPath) wx.getFileSystemManager().unlink({ filePath: temporaryPath, fail() {} });
        this._recoloring = false;
        if (this._alive) { this.setData({ recoloring: false }); this.triggerEvent('processing', { busy: false }); }
      }
    },
    _setColor(value) {
      const color = ink.normalizeColor(value), channels = [1, 3, 5].map(offset => parseInt(color.slice(offset, offset + 2), 16));
      this.setData({ color, colorInput: color, red: channels[0], green: channels[1], blue: channels[2], erasing: false, notice: '' });
    },
    toggleCustom() { this.setData({ custom: !this.data.custom }); },
    setHex(event) {
      const value = event.detail.value;
      if (!/^#[0-9a-f]{6}$/i.test(value)) return this.showPadError(copy.colorInvalid);
      this._setColor(value);
    },
    setChannel(event) {
      const values = [1, 3, 5].map(offset => parseInt(this.data.color.slice(offset, offset + 2), 16));
      values[Number(event.currentTarget.dataset.channel)] = Number(event.detail.value);
      const color = '#' + values.map(value => value.toString(16).padStart(2, '0')).join('');
      this.setData({ color, colorInput: color, red: values[0], green: values[1], blue: values[2], erasing: false });
    },
    setPenStyle(event) { this.setData({ penStyle: event.currentTarget.dataset.style === 'soft' ? 'soft' : 'hard', erasing: false }); },
    setWidth(event) { const value = Number(event.currentTarget.dataset.width); if (Number.isFinite(value) && value > 0) this.setData({ penWidth: value }); },
    toggleEraser() { this.setData({ erasing: !this.data.erasing }); },
    onUndo() { this._historyChange(false); }, onRedo() { this._historyChange(true); },
    _historyChange(forward) {
      this.onTouchCancel(); const page = (forward ? ink.redo : ink.undo)(this._history, this._draft && this._draft.materials); this.triggerEvent('historychange'); this._syncHistory();
      if (page != null && page !== this.properties.page) this.triggerEvent('pagechange', { page }); else this._render();
    },
    onClear() { appToast.showModal({ title: this._blank ? copy.clearPadTitle : copy.clearTitle, content: this._blank ? copy.clearPadBody : copy.clearBody, success: result => {
      if (!this._alive || !result.confirm) return;
      ink.appendOperation(this._history, { page: this.properties.page, type: 'clear' }); this._syncHistory(); this._render();
    } }); },
    zoomIn() { this._zoom = Math.min(16, this._zoom * 1.25); this._render(); },
    zoomOut() { this._zoom = Math.max(1, this._zoom / 1.25); this._render(); },
    fit() { this._zoom = 1; this._panX = 0; this._panY = 0; this._render(); },
    async exportPage(layer) {
      const size = ink.exportSize(this._documentWidth, this._documentHeight);
      const region = layer ? ink.groupExportRegion(layer, size.width, size.height) : { left: 0, top: 0, width: size.width, height: size.height };
      this._layer.width = region.width; this._layer.height = region.height;
      this._inkCtx.clearRect(0, 0, this._layer.width, this._layer.height);
      if (layer) ink.renderExportGroup(this._inkCtx, this._export, this._history, layer, size.width, size.height, region);
      else ink.renderInk(this._inkCtx, this._history, this.properties.page, this._layer.width, this._layer.height);
      const width = this._layer.width, height = this._layer.height;
      const bounds = ink.alphaBounds(this._inkCtx.getImageData(0, 0, width, height).data, width, height);
      if (!bounds) { this._resizeSurface(); this._render(); return null; }
      const canvas = this._export; canvas.width = bounds.width; canvas.height = bounds.height;
      canvas.getContext('2d').drawImage(this._layer, bounds.left, bounds.top, bounds.width, bounds.height, 0, 0, bounds.width, bounds.height);
      this._resizeSurface(); this._render();
      let imageData = await new Promise((resolve, reject) => {
        wx.canvasToTempFilePath({ canvas, fileType: 'png', width: bounds.width, height: bounds.height,
          destWidth: bounds.width, destHeight: bounds.height, success: file => {
            const fs = wx.getFileSystemManager(), release = () => fs.unlink({ filePath: file.tempFilePath, fail() {} });
            fs.readFile({ filePath: file.tempFilePath, encoding: 'base64',
              success: value => { release(); resolve('data:image/png;base64,' + value.data); }, fail: error => { release(); reject(error); } });
          }, fail: reject }, this);
      });
      if (this._blank) imageData = ink.withSignatureWidth(imageData, ink.pageWidthMm({ pad: true }) * bounds.width / size.width);
      if (imageData.length > Math.ceil(2 * 1024 * 1024 * 4 / 3) + 64) throw new Error('too_large');
      return { imageData, widthRatio: bounds.width / size.width, positionX: (region.left + bounds.left + bounds.width / 2) / size.width,
        positionY: (region.top + bounds.top + bounds.height / 2) / size.height, page: this.properties.page };
    },
    async onConfirm() {
      try {
        const exported = await this.exportPage();
        if (!this._alive || this._hidden) return;
        if (!exported) return this.showPadError(copy.empty);
        this.triggerEvent('confirm', exported);
      } catch (error) { this.showPadError(error.message === 'too_large' ? copy.tooLarge : copy.exportFailed); }
    }
  }
});
