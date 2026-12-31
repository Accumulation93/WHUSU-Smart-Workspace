const showActionIssue = require('../../package-resources/utils/actionFeedback');
const copy = require('../../../../locales/zh-CN/identityCard');
const authorizationCopy = require('../../../../locales/zh-CN/authorization');
const common = require('../../../../locales/zh-CN/common');
const { backToPortal } = require('../../../../locales/zh-CN/home').text;
const { reLaunchTrustedRoute } = require('../../../../utils/trustedNavigation');
const heroCopy = require('../../../../locales/zh-CN/generated/components/workspace-hero/workspace-hero');
const { callFunction, createResultError, createLocalError, getErrorText } = require('../../../../utils/api');
const { readCurrentAuthorizationAccess } = require('../../../../utils/authorizationAccess');
const orgSession = require('../../../../utils/orgSession');
const eventBus = require('../../../../utils/eventBus');
const { outputFile } = require('../../package-resources/utils/fileIO');
const { getNavigationBarMetrics } = require('../../../../utils/navigationBarMetrics');
const { formatDetailTime } = require('../../../../utils/dateTime');
// 身份卡当前时钟是秒级展示的唯一例外，历史核验时间仍使用分钟格式。
function formatCurrentTime() {
  const now = Date.now();
  const currentTimeText = formatDetailTime(now) + ':' + ('0' + new Date(now).getUTCSeconds()).slice(-2);
  return { currentTimeText, currentDateText: currentTimeText.slice(0, 10), currentClockText: currentTimeText.slice(11) };
}
function presentCard(value) {
  if (!value) return null;
  const facts = value.positionFacts || {};
  const position = facts.assignmentLabel || (facts.role === 'admin'
    ? (facts.adminLevel === 'super_admin' ? heroCopy.copy_ccd219e5f1 : heroCopy.copy_c01a9aef59)
    : facts.hasAssignment === false ? copy.noPosition : '');
  return Object.assign({}, value, {
    state: ({ admin_active: copy.adminActive, active: copy.active, no_position: copy.noPosition })[value.stateCode] || '',
    positionIsState: value.stateCode === 'no_position' && position === copy.noPosition,
    position, department: facts.department || '', identityCategory: facts.identityCategory || '', workGroup: facts.workGroup || '', hasPositionDetails: Boolean(facts.department || facts.identityCategory || facts.workGroup)
  });
}
Page({
  behaviors: [require('../../../../utils/operationEvents').use('changePolicy goPortal load loadPolicy onLoad savePolicy showOriginal switchCode')],
  data: { copy, common, saveLabel: authorizationCopy.save, policyDeniedLabel: authorizationCopy.forbidden, navigationTitle: copy.navigationTitle, navTopPx: 0, publicView: false, card: null, valid: false, loading: false, qrLoading: false, image: '', verificationImage: '', miniProgramImage: '', codeMode: 'verification', notice: '',
    backToPortal, policyDenied: false, policyAllowed: false, policy: null, canUpdatePolicy: false, policyLoading: false, policySaving: false, policyDirty: false, policyNotice: '' },
  onLoad(options) {
    this._envVersion = 'release';
    try { this._envVersion = wx.getAccountInfoSync().miniProgram.envVersion || 'release'; } catch (_) {}
    this._contextChanged = () => {
      this._retainedImagePath = '';
      this.clear();
      if (this._visible) this.load();
    };
    eventBus.on('auth:contextChanged', this._contextChanged);
    eventBus.on('auth:selectionChanged', this._contextChanged);
    eventBus.on('org:changed', this._contextChanged);
    let token = String(options.scene || options.token || '');
    try { token = decodeURIComponent(token); } catch (_) { token = 'invalid'; }
    this._token = token;
    this.setData({ publicView: Boolean(token), managementOnly: !token && options.area === 'management', timeLabel: token ? copy.checkedAt : copy.currentTime, navTopPx: getNavigationBarMetrics().totalHeight });
  },
  onShow() { this._visible = true; this._retainedImagePath = ''; this.load(); },
  onHide() {
    this._visible = false;
    // 预览原图也会隐藏页面。只留未提交的开关，返回后重新核对权限和版本。
    const draft = this.data.policyDirty && this.data.policy && !this.data.policySaving
      ? { snapshot: this._policySnapshot, policy: this.data.policy } : null;
    this.clear();
    this._hiddenPolicy = draft;
  },
  onUnload() {
    this._visible = false; this._retainedImagePath = ''; this.clear();
    eventBus.off('auth:contextChanged', this._contextChanged);
    eventBus.off('auth:selectionChanged', this._contextChanged);
    eventBus.off('org:changed', this._contextChanged);
  },
  onResize() { this.setData({ navTopPx: getNavigationBarMetrics().totalHeight }); },
  goPortal() { reLaunchTrustedRoute('/subpackages/main/pages/portal/portal'); },
  clear() {
    orgSession.invalidateRequests(this);
    this._savedPolicy = null;
    this._policySnapshot = null;
    this._hiddenPolicy = null;
    this.clearCard({ policyDenied: false, policyAllowed: false, policy: null, canUpdatePolicy: false, policyLoading: false, policySaving: false, policyDirty: false, policyNotice: '' });
  },
  releaseImages() {
    (this._imagePaths || []).filter(filePath => filePath !== this._retainedImagePath).forEach(filePath => wx.getFileSystemManager().unlink({ filePath, fail: function() {} }));
    this._imagePaths = (this._imagePaths || []).filter(filePath => filePath === this._retainedImagePath);
    return { image: '', verificationImage: '', miniProgramImage: '', codeMode: 'verification' };
  },
  clearCard(extra) {
    clearInterval(this._clockTimer);
    this._clockTimer = null;
    this.setData(Object.assign(this.releaseImages(), {
      card: null,
      notice: '', valid: false, loading: false, qrLoading: false,
      currentTimeText: '', currentDateText: '', currentClockText: '', checkedAtText: '',
      heroTone: orgSession.getSnapshot().role === 'admin' ? 'admin' : 'blue'
    }, extra));
  },
  applyPolicy(result, notice) {
    this._savedPolicy = result.policy;
    this._policySnapshot = orgSession.getSnapshot();
    const draft = this._hiddenPolicy;
    this._hiddenPolicy = null;
    const state = { policy: result.policy, canUpdatePolicy: result.canUpdate === true, policyDirty: false, policyNotice: notice || '' };
    if (draft && state.canUpdatePolicy && orgSession.isCurrent(draft.snapshot)) {
      if (draft.policy.version === result.policy.version) {
        state.policy = draft.policy;
        state.policyDirty = true;
      } else state.policyNotice = authorizationCopy.conflict;
    }
    this.setData(state);
  },
  denyPolicy() {
    this._hiddenPolicy = null;
    this._savedPolicy = null;
    this._policySnapshot = null;
    this.setData({ policyDenied: true, policyAllowed: false, policy: null, canUpdatePolicy: false, policyDirty: false, policyNotice: '' });
  },
  async loadPolicy() {
    if (this.data.policySaving || this._token) return;
    const request = orgSession.beginRequest(this, 'identityCardPolicy');
    const current = () => orgSession.isRequestCurrent(this, request);
    this.setData({ policyLoading: true, policyNotice: '', policyDenied: false });
    try {
      const access = await readCurrentAuthorizationAccess();
      if (!current()) return;
      const allowed = !!access && ['identity.cardPolicy.read', 'identity.cardPolicy.update']
        .some(capability => access.grantedCapabilities.includes(capability));
      if (!allowed) return this.denyPolicy();
      this.setData({ policyAllowed: true });
      const result = await callFunction({ name: 'getIdentityCardPolicy', data: {} });
      if (!current()) return;
      if (result.status !== 'success') throw createResultError(result, copy.management.loadFailed);
      this.applyPolicy(result);
    } catch (error) {
      if (current() && (this.data.managementOnly || this.data.policyAllowed)) {
        if (error && (error.statusCode === 403 || error.code === 'authorization_forbidden')) return this.denyPolicy();
        this.setData({ policy: null, canUpdatePolicy: false, policyNotice: copy.management.loadFailed });
        showActionIssue('read');
      }
    } finally { if (current()) this.setData({ policyLoading: false }); }
  },
  changePolicy(event) {
    const key = event.currentTarget.dataset.key;
    if (this.data.policySaving || !['issueEnabled', 'publicVerificationEnabled'].includes(key)) return;
    if (!this.data.canUpdatePolicy || !orgSession.isCurrent(this._policySnapshot)) return showActionIssue('forbidden');
    const policy = Object.assign({}, this.data.policy, { [key]: event.detail.value === true });
    this.setData({ policy, policyDirty: policy.issueEnabled !== this._savedPolicy.issueEnabled
      || policy.publicVerificationEnabled !== this._savedPolicy.publicVerificationEnabled, policyNotice: '' });
  },
  async savePolicy() {
    if (!this.data.policyDirty || this.data.policySaving) return;
    if (!this.data.canUpdatePolicy || !orgSession.isCurrent(this._policySnapshot)) return showActionIssue('forbidden');
    const request = orgSession.beginRequest(this, 'identityCardPolicy');
    const current = () => orgSession.isRequestCurrent(this, request);
    const { version, issueEnabled, publicVerificationEnabled } = this.data.policy;
    this.setData({ policySaving: true, policyNotice: '' });
    try {
      const result = await callFunction({ name: 'saveIdentityCardPolicy', data: { expectedVersion: version, issueEnabled, publicVerificationEnabled } });
      if (!current()) return;
      if (result.status !== 'success') throw createResultError(result, authorizationCopy.operationFailed);
      this.applyPolicy(result, copy.management.saved);
      if (this.data.managementOnly) return;
      const saved = result.policy;
      // 单独停止发码时仍允许使用当前有效码。关闭公开核验则立即移除两张图。
      if (saved.publicVerificationEnabled && !saved.issueEnabled && this.data.image) return;
      this._retainedImagePath = '';
      const skipIssue = !saved.publicVerificationEnabled || !saved.issueEnabled;
      if (skipIssue && this.data.valid && this.data.card && !this.data.qrLoading) {
        this.setData(Object.assign(this.releaseImages(), { notice: copy.codeDisabledByPolicy }));
        return;
      }
      return this.loadCard(skipIssue);
    } catch (error) {
      if (current()) this.setData({ policy: null, canUpdatePolicy: false, policyNotice: getErrorText(error, authorizationCopy.operationFailed) });
    } finally { if (current()) this.setData({ policySaving: false }); }
  },
  switchCode(e) {
    const codeMode = e.currentTarget.dataset.mode;
    if (codeMode !== 'verification' && codeMode !== 'miniProgram') return;
    const image = codeMode === 'verification' ? this.data.verificationImage : this.data.miniProgramImage;
    if (image) this.setData({ codeMode, image });
  },
  showOriginal() {
    if (!this.data.image) return;
    this._retainedImagePath = this.data.image;
    return outputFile({ filePath: this.data.image, fileName: copy.imageName + (this.data.image.endsWith('.jpg') ? '.jpg' : '.png'), modes: ['preview', 'save'] });
  },
  async load() {
    if (orgSession.consume(this).changed) this.clear();
    if (!this._token && !orgSession.getSnapshot().token) {
      this.clear();
      this.setData({ notice: copy.login });
      return;
    }
    if (this.data.managementOnly) return this.loadPolicy();
    // 个人刷新只替换身份卡请求，避免覆盖未保存的开关或打断正在保存的策略。
    if (!this._token && !this.data.policy && !this.data.policyLoading && !this.data.policySaving) this.loadPolicy();
    return this.loadCard(false);
  },
  async loadCard(skipIssue) {
    const request = orgSession.beginRequest(this, 'identityCard');
    const current = () => orgSession.isRequestCurrent(this, request);
    this._retainedImagePath = '';
    this.clearCard({ loading: true });
    try {
      const result = await callFunction({ name: this._token ? 'verifyIdentityCard' : 'getMyIdentityCard', data: this._token ? { token: this._token } : {} });
      if (!current()) return;
      if (result.status !== 'success') throw createResultError(result, copy.failure);
      this.setData({ loading: false, valid: result.valid, card: presentCard(result.card), notice: result.valid ? '' : this._token ? copy.verificationUnavailable : copy.personalUnavailable });
      if (result.valid) {
        this.setData(Object.assign(formatCurrentTime(), { checkedAtText: result.checkedAt ? formatDetailTime(result.checkedAt) : '' }));
        this._clockTimer = setInterval(() => {
          if (current()) this.setData(formatCurrentTime());
        }, 1000);
      }
      if (this._token || !result.valid) return;
      if (skipIssue || result.codeDisabledByPolicy === true) {
        this.setData({ notice: copy.codeDisabledByPolicy });
        return;
      }
      this.setData({ qrLoading: true });
      const generated = await callFunction({ name: 'createMyIdentityCardCode', data: { envVersion: this._envVersion } });
      if (!current()) return;
      if (generated.status !== 'success') throw createResultError(generated, copy.qrFailure);
      if (!generated.valid || !/^data:image\/(png|jpeg);base64,/.test(generated.image || '')) throw createLocalError(copy.qrFailure);
      const paths = [];
      this._imageSerial = (this._imageSerial || 0) + 1;
      const prefix = wx.env.USER_DATA_PATH + '/identity-card-' + Date.now() + '-' + this._imageSerial + '-';
      try {
        for (const source of [generated.image, generated.verificationImage || generated.image]) {
          if (!current()) return;
          if (!/^data:image\/(png|jpeg);base64,/.test(source)) throw createLocalError(copy.qrFailure);
          const filePath = prefix + paths.length + (source.indexOf('image/png') >= 0 ? '.png' : '.jpg');
          await new Promise((resolve, reject) => wx.getFileSystemManager().writeFile({ filePath, data: source.slice(source.indexOf(',') + 1), encoding: 'base64', success: resolve, fail: reject }));
          paths.push(filePath);
        }
        if (!current()) return;
        this._imagePaths = paths;
        this.setData({ image: paths[1], verificationImage: paths[1], miniProgramImage: paths[0], card: presentCard(generated.card) });
      } finally {
        if (!current() || this._imagePaths !== paths) paths.forEach(filePath => wx.getFileSystemManager().unlink({ filePath, fail: function() {} }));
      }
    } catch (error) { if (current()) this.setData({ notice: getErrorText(error, this.data.qrLoading ? copy.qrFailure : copy.failure) }); }
    finally { if (current()) this.setData({ loading: false, qrLoading: false }); }
  }
});
