const appToast = require('../../../../utils/appToast');
const { readSignatureTemplates } = require('../../utils/signatureTemplates');
const localeCopy = require('../../package-resources/locales/zh-CN/generated/subpackages/audit/pages/signatureManager/signatureManager');
const { callFunction, getErrorText, showShortToast } = require('../../../../utils/api');
const orgSession = require('../../../../utils/orgSession');
const { formatAbsoluteDate } = require('../../../../utils/dateTime');
const drafts = require('../../../../utils/auditSigningDrafts');
const { navigateToTrustedRoute, reLaunchTrustedRoute } = require('../../../../utils/trustedNavigation');
const signingCopy = require('../../package-resources/locales/zh-CN/auditSigning');
const feedback = require('../../../../locales/zh-CN/requestFeedback');

const { getNavigationBarMetrics } = require('../../../../utils/navigationBarMetrics');
Page({
  behaviors: [require('../../../../utils/operationEvents').use('cancelCreate deleteSignature editSignature loadSignatures onLoad openSignatureWorkspace saveDrawnSignature setDefault startCreate')],
  // 顶栏高度：顶栏自绘后 100vh 是整屏高度，横竖屏切换要重算页面容器的补偿高度。
  applyNavigationBarMetrics() {
    this.setData({ navTopPx: getNavigationBarMetrics().totalHeight });
  },

  onResize() {
    this.applyNavigationBarMetrics();
  },

  onLoad() {
    this.applyNavigationBarMetrics();
  },
  data: {
    navigationTitle: localeCopy.navigationTitle,
    navTopPx: 0,
    localeCopy,
    signingCopy, signatureDrawImage: '',
    signatures: [],
    hasSignatures: false,
    loading: false,
    loadError: '',
    creating: false,
    editingSignature: null
  },

  onShow() {
    const organizationState = orgSession.consume(this);
    this._hidden = !organizationState.snapshot.token;
    if (this._hidden || organizationState.changed) this.clearSignatureContext();
    if (this._hidden) return reLaunchTrustedRoute('/subpackages/main/pages/login/login');
    if (this._signatureSave) {
      const task = this._signatureSave;
      // 等页面内的自绘消息组件重新显示后再反馈保存结果。
      if (typeof wx.nextTick === 'function') return wx.nextTick(() => this.finishSignatureSave(task));
      return this.finishSignatureSave(task);
    }
    return this.loadSignatures();
  },

  onHide() {
    this._hidden = true;
    this._signatureNotice = null;
    this._deleteConfirm = null;
    orgSession.invalidateRequests(this);
  },
  onUnload() { this.onHide(); this._signatureSave = null; this._templateDraft = null; },

  clearSignatureContext() {
    orgSession.invalidateRequests(this);
    this._templateDraft = null;
    this._signatureSave = null;
    this._signatureNotice = null;
    this._deleteConfirm = null;
    this.setData({ signatures: [], hasSignatures: false, creating: false, editingSignature: null, signatureDrawImage: '', loading: false, loadError: '' });
  },

  signatureActionContext() {
    if (this._hidden || this._signatureNotice || this.data.loading) return null;
    const snapshot = orgSession.getSnapshot();
    const previous = this._activeOrgSnapshot;
    if (snapshot.token && (!previous || orgSession.isCurrent(previous))) return snapshot;
    this.clearSignatureContext();
    const notice = {};
    this._signatureNotice = notice;
    appToast.showModal({
      content: snapshot.token ? feedback.referenceChanged
        : previous && previous.token ? feedback.sessionExpired : feedback.loginRequired,
      showCancel: false,
      complete: result => {
        if (this._hidden || this._signatureNotice !== notice) return;
        this._signatureNotice = null;
        if (!result.confirm) return;
        // 只按当前身份重新进入，不保留原签名，也不重新发起写入。
        const current = orgSession.consume(this);
        if (!current.snapshot.token) return reLaunchTrustedRoute('/subpackages/main/pages/login/login');
        return this.loadSignatures();
      }
    });
    return null;
  },

  async loadSignatures(savedTitle) {
    if (this._hidden || this._signatureSave || this._signatureNotice) return;
    const request = orgSession.beginRequest(this, 'signatures');
    this.setData({ loading: true, loadError: '' });
    let signatures;
    let loadError;
    try {
      const res = await callFunction({ name: 'listMySignatures', data: {} });
      signatures = readSignatureTemplates(res);
      if (!signatures) loadError = getErrorText(res, signingCopy.signatureFailed);
    } catch (error) {
      loadError = getErrorText(error, signingCopy.signatureFailed);
    }
    if (!orgSession.isRequestCurrent(this, request)) return;
    if (!signatures) {
      this.setData({ loading: false, signatures: [], hasSignatures: false, loadError: loadError || signingCopy.signatureFailed });
      if (loadError && typeof savedTitle === 'string') appToast.showModal({ title: savedTitle, content: loadError, showCancel: false });
      else if (loadError) showShortToast(loadError);
      return;
    }
    this.setData({ signatures, hasSignatures: signatures.length > 0, loading: false });
  },

  startCreate() { this.openSignaturePad(null); },

  editSignature(e) {
    if (this._hidden || this._signatureNotice) return;
    const id = e.currentTarget.dataset.id;
    const sig = this.data.signatures.find((s) => s.id === id);
    if (!sig) return showShortToast(signingCopy.signatureFailed);
    this.openSignaturePad(sig);
  },

  openSignatureWorkspace() { this.openSignaturePad(this.data.editingSignature); },

  openSignaturePad(editingSignature) {
    const snapshot = this.signatureActionContext();
    if (!snapshot) return;
    drafts.store.bind(JSON.stringify([snapshot.orgId, snapshot.contextId, snapshot.role]));
    const id = editingSignature ? editingSignature.id : 'new';
    const draft = drafts.store.open('signature-template-' + id), file = { id: 'signature-template-' + id, fileName: signingCopy.padTitle };
    // 只有签名板确认返回才展示预览。取消重写时仍保留上次确认的内容。
    drafts.setHandoff({ draft, file, pad: true, mode: 'pen', confirm: exports => {
      if (!orgSession.isCurrent(snapshot)) return;
      this._templateDraft = draft;
      this.setData({ editingSignature, signatureDrawImage: exports[0].imageData, creating: true });
    } });
    navigateToTrustedRoute('/subpackages/audit/pages/signing/signing');
  },
  saveDrawnSignature() { if (this.data.signatureDrawImage && !this.data.loading) return this.saveSignature(this.data.signatureDrawImage); },

  cancelCreate() {
    if (this._templateDraft) this._templateDraft.files = {};
    this._templateDraft = null;
    this.setData({ creating: false, editingSignature: null, signatureDrawImage: '' });
  },

  onSignatureDrawConfirm(e) {
    const imageData = e.detail.imageData;
    this.saveSignature(imageData);
  },

  saveSignature(imageData) {
    const editingSig = this.data.editingSignature;
    const data = {
      id: editingSig ? editingSig.id : '',
      name: editingSig ? editingSig.name : localeCopy.signatureDefaultName(formatAbsoluteDate(Date.now())),
      imageData
    };
    return this.submitSignatureChange(() => callFunction({ name: 'saveSignature', data }),
      editingSig ? localeCopy.copy_1c620d13e8 : localeCopy.copy_082505816e, true);
  },

  async submitSignatureChange(send, notice, editing) {
    if (this._signatureSave) return;
    const snapshot = this.signatureActionContext();
    if (!snapshot) return;
    const task = { snapshot, editing, notice, finished: false };
    this._signatureSave = task;
    this.setData({ loading: true });
    try {
      const res = await send();
      task.saved = !!res && res.status === 'success';
      if (!task.saved) task.error = getErrorText(res, feedback.writeResultUnknown);
    } catch (error) {
      task.error = getErrorText(error, feedback.writeResultUnknown);
    }
    task.finished = true;
    return this.finishSignatureSave(task);
  },

  // 后台返回时只接收原请求的结果。等待期间保持按钮禁用，不重发保存请求。
  finishSignatureSave(task) {
    if (this._signatureSave !== task || !task.finished || this._hidden || !orgSession.isCurrent(task.snapshot)) return;
    this._signatureSave = null;
    if (task.saved) {
      if (task.editing) this.cancelCreate();
      return this.loadSignatures(task.notice);
    }
    const unknown = !task.error || task.error === feedback.writeResultUnknown || task.error === feedback.unsupportedResult;
    showShortToast(unknown ? feedback.writeResultUnknown : task.error);
    if (unknown) return this.loadSignatures();
    this.setData({ loading: false });
  },

  deleteSignature(e) {
    if (this._deleteConfirm || !this.signatureActionContext()) return;
    const id = e.currentTarget.dataset.id;
    const request = orgSession.beginRequest(this, 'deleteSignatureConfirm');
    this._deleteConfirm = request;
    appToast.showModal({
      title: localeCopy.copy_7f31eec657,
      content: localeCopy.copy_da92c43d07,
      complete: modalRes => {
        if (this._hidden || this._deleteConfirm !== request) return;
        this._deleteConfirm = null;
        if (!modalRes.confirm) return;
        if (!orgSession.isRequestCurrent(this, request)) {
          this.signatureActionContext();
          return;
        }
        if (!this.data.signatures.some(item => item.id === id)) return showShortToast(signingCopy.signatureFailed);
        return this.submitSignatureChange(() => callFunction({ name: 'deleteSignature', data: { id } }), localeCopy.copy_1c47adeb46);
      }
    });
  },

  setDefault(e) {
    const id = e.currentTarget.dataset.id;
    if (this._hidden || this._signatureSave || this._signatureNotice) return;
    const signature = this.data.signatures.find(item => item.id === id);
    if (!signature) return showShortToast(signingCopy.signatureFailed);
    if (signature.isDefault) return;
    return this.submitSignatureChange(() => callFunction({ name: 'setDefaultSignature', data: { id } }), localeCopy.copy_ce2b164f35);
  }
});
