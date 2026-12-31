'use strict';
const showActionIssue = require('../../package-resources/utils/actionFeedback');
const ui = require('../../../../locales/zh-CN/authorization');
const feedback = require('../../../../locales/zh-CN/requestFeedback');
const appToast = require('../../../../utils/appToast');
const presentation = require('../../utils/authorizationPresentation');
const { callFunction, getErrorText, showShortToast, createResultError, createLocalError } = require('../../../../utils/api');
const orgSession = require('../../../../utils/orgSession');
const { getNavigationBarMetrics } = require('../../../../utils/navigationBarMetrics');
const { formatListTime } = require('../../../../utils/dateTime');
const { navigateToTrustedRoute, reLaunchTrustedRoute } = require('../../../../utils/trustedNavigation');

function targetIds(options) {
  if (!['delete', 'deleteDelegation', 'publish'].includes(options.kind)) return null;
  let ids = [options.id];
  if (options.ids !== undefined) {
    if (options.kind !== 'delete' || options.id) return null;
    // 列表用 encodeURIComponent 发送。兼容宿主已经解码的 JSON，不对标识内容重复解码。
    try {
      const raw = String(options.ids).trim();
      ids = JSON.parse(raw.startsWith('[') ? raw : decodeURIComponent(raw));
    } catch (_) { return null; }
  }
  return Array.isArray(ids) && ids.length && ids.length <= 500 && new Set(ids).size === ids.length
    && ids.every(id => typeof id === 'string' && id.trim()) ? ids : null;
}

function emptyPreview() {
  return { ready: false, cards: [], labels: [], impactText: '', restoreVersion: 0, restoreTitle: '',
    schemeBlocked: false, blockedOperations: [], notice: '' };
}

Page({
  behaviors: [require('../../../../utils/operationEvents').use('cancel confirm editBlockedScheme load onLoad previewVersion')],
  data: { ui, navTopPx: 0, heroTone: 'blue', loading: true, busy: false, notice: '', deleting: false, ready: false,
    targetName: '', impactText: '', cards: [], labels: [], versions: [], restoreVersion: 0, previewOnly: false, deletingDelegation: false, unified: false,
    schemeBlocked: false, blockedOperations: [], canEditScheme: false, missingTarget: false, restoreTitle: '', restoring: false },
  onLoad: function(options = {}) {
    this._options = options;
    this._targetIds = targetIds(options);
    this.setData({ deleting: ['delete', 'deleteDelegation'].includes(options.kind), deletingDelegation: options.kind === 'deleteDelegation',
      missingTarget: !this._targetIds, navTopPx: getNavigationBarMetrics().totalHeight });
  },
  onShow: function() { this._active = true; orgSession.consume(this); this.setData({ heroTone: orgSession.getSnapshot().role === 'admin' ? 'admin' : 'blue' }); this.load(); },
  onResize: function() { this.setData({ navTopPx: getNavigationBarMetrics().totalHeight }); },
  onHide: function() { this.clear(); },
  onUnload: function() { this.clear(); },
  clear: function() {
    this._active = false; orgSession.invalidateRequests(this); this._state = null; this._directory = null; this._payload = null;
    this._schemePayload = null;
    this.setData(Object.assign(emptyPreview(), { targetName: '', versions: [], busy: false,
      restoring: false, canEditScheme: false, previewOnly: false, unified: false }));
  },
  call: async function(name, data) {
    const result = await callFunction({ name, data });
    if (result.status !== 'success') {
      const error = createResultError(result, ui.operationFailed);
      error.data = result;
      throw error;
    }
    return result;
  },
  load: async function() {
    if (this.data.busy || !this._active) return;
    const request = orgSession.beginRequest(this, 'authorizationChanges');
    this._payload = null;
    this._schemePayload = null;
    this._state = null;
    this._directory = null;
    this.setData(Object.assign(emptyPreview(), { loading: true, targetName: '', versions: [], canEditScheme: false }));
    try {
      if (!this._targetIds) throw createLocalError(feedback.resourceUnavailable);
      const results = await Promise.all([this.call('getAuthorizationManagement', {}), this.call('getAuthorizationCandidates', {})]);
      if (!this._active || !orgSession.isRequestCurrent(this, request)) return;
      if (results[0].canManage === false) throw createLocalError(ui.forbidden);
      this._state = results[0]; this._directory = results[1];
      let result;
      if (this.data.deletingDelegation) {
        if (!this._state.isSuper && !this._state.canManageDelegations) throw createLocalError(ui.forbidden);
        const selected = this._state.delegations.find(item => item.id === this._options.id);
        if (!selected) throw createLocalError(feedback.resourceUnavailable);
        this._payload = { id: selected.id, version: selected.version, expectedRevision: this._state.revision };
        result = await this.call('previewAuthorizationDelegationDeletion', this._payload);
        if (!this._active || !orgSession.isRequestCurrent(this, request)) return;
        if (result.delegation.id !== selected.id || result.delegation.version !== selected.version
          || (result.revision != null && result.revision !== this._state.revision)) throw createLocalError(ui.conflict);
        this.setData({ targetName: selected.name });
        result = { peopleCount: result.impact.peopleCount, roleCount: result.impact.roleCount,
          rules: [{ id: selected.id, name: selected.name, delegation: result.delegation,
            impact: { before: result.delegation.envelope, roles: result.impact.roles } }] };
      } else if (this.data.deleting) {
        const byId = new Map(this._state.rules.map(rule => [rule.id, rule]));
        const selected = this._targetIds.map(id => byId.get(id));
        if (selected.some(item => !item)) throw createLocalError(feedback.resourceUnavailable);
        if (selected.some(item => item.canEdit === false)) throw createLocalError(ui.forbidden);
        this._payload = { expectedRevision: this._state.revision, rules: selected.map(rule => ({ id: rule.id, version: rule.version })) };
        result = await this.call('previewAuthorizationRuleDeletion', this._payload);
        if (!this._active || !orgSession.isRequestCurrent(this, request)) return;
        this.setData({ targetName: ui.selectedRules(selected.length) });
      } else {
        const scheme = this._state.schemes.find(item => item.id === this._options.id);
        if (!scheme) throw createLocalError(feedback.resourceUnavailable);
        this._schemePayload = { id: scheme.id, version: scheme.version, expectedRevision: this._state.revision };
        this.setData({ targetName: scheme.name, canEditScheme: scheme.canEdit !== false });
        const [preview, history] = await Promise.all([
          this.call('previewAuthorizationScheme', this._schemePayload).then(value => ({ value }), failure => ({ failure })),
          this.call('getAuthorizationSchemeVersions', { id: scheme.id })
        ]);
        if (!this._active || !orgSession.isRequestCurrent(this, request)) return;
        this.setData({ versions: history.versions.map(item => ({
          version: item.version, title: ui.schemeVersion(item.version), publishedAtText: formatListTime(item.publishedAt, { reviewStatus: item.publishedAtReviewStatus }),
          labels: this.labels(item.capabilities), blocked: !!(item.blockedCapabilityKeys && item.blockedCapabilityKeys.length) })) });
        if (preview.failure) throw preview.failure;
        if (scheme.canPublish === false) throw createLocalError(ui.forbidden);
        this._payload = this._schemePayload;
        result = preview.value;
      }
      this.present(result);
    } catch (error) {
      if (this._active && orgSession.isRequestCurrent(this, request)) this.reportFailure(error, 0, false);
    } finally {
      if (this._active && orgSession.isRequestCurrent(this, request)) this.setData({ loading: false });
    }
  },
  labels: function(values) { return (values || []).map(key => presentation.capabilityLabel(key, this._state.catalog, ui)); },
  reportFailure: function(error, version, writing) {
    this._payload = null;
    if (this.showSchemeRestriction(error, version)) return;
    this._schemePayload = null;
    this._state = null;
    this._directory = null;
    const rejected = (error.statusCode >= 400 && error.statusCode < 500 && error.statusCode !== 408)
      || /^(authorization_|invalid_authorization_)/.test(error.code || '');
    const unknown = writing && !rejected;
    const notice = unknown ? feedback.writeResultUnknown : getErrorText(error, writing ? feedback.writeRejected : feedback.readFailed);
    this.setData(Object.assign(emptyPreview(), { notice, targetName: '', versions: [], canEditScheme: false }));
    if (notice && !error.silent) appToast.showModal({ title: unknown ? feedback.unknownTitle : feedback.incompleteTitle,
      content: notice, showCancel: false });
  },
  showSchemeRestriction: function(error, version) {
    if (this.data.deleting || !this._schemePayload || error.code !== 'authorization_special_capabilities') return false;
    const keys = error.data && Array.isArray(error.data.blockedCapabilityKeys) ? error.data.blockedCapabilityKeys : [];
    const notice = version ? ui.unified.schemeRestoreBlocked : ui.unified.schemePublishBlocked;
    this.setData(Object.assign(emptyPreview(), { schemeBlocked: true, restoreVersion: version,
      blockedOperations: keys.map(key => ({ key, label: presentation.capabilityLabel(key, this._state.catalog, ui) })),
      notice }));
    appToast.showModal({ title: feedback.incompleteTitle, content: notice, showCancel: false });
    return true;
  },
  editBlockedScheme: function() {
    if (this.data.busy || !this.data.schemeBlocked || !this._schemePayload) return;
    if (!this.data.canEditScheme) return showActionIssue('forbidden');
    navigateToTrustedRoute('/subpackages/org/pages/authorizationEditor/authorizationEditor?kind=scheme&id=' + encodeURIComponent(this._schemePayload.id));
  },
  sections: function(policy, delegation) {
    if (!policy) throw createLocalError(ui.conflict);
    const sections = presentation.policySections(policy, this._directory, this._state.catalog, ui);
    if (delegation) {
      sections.delegates = presentation.policySections({ subjects: delegation.subjects }, this._directory, this._state.catalog, ui).subjects;
      sections.enabledText = delegation.enabled ? ui.enabled : ui.disabled;
    }
    sections.startsAtText = policy.startsAt ? formatListTime(policy.startsAt, { reviewStatus: policy.startsAtReviewStatus }) : '';
    sections.endsAtText = policy.endsAt ? formatListTime(policy.endsAt, { reviewStatus: policy.endsAtReviewStatus }) : '';
    return sections;
  },
  present: function(result) {
    if (!Number.isInteger(result.peopleCount) || !Number.isInteger(result.roleCount) || result.peopleCount < 0
      || result.peopleCount > result.roleCount || !Array.isArray(result.rules)
      || (result.revision != null && result.revision !== this._state.revision)) throw createLocalError(ui.conflict);
    if (this.data.deleting) {
      const expected = new Set(this._targetIds);
      if (result.rules.length !== expected.size || result.rules.some(rule => !expected.delete(rule.id))) throw createLocalError(ui.conflict);
    } else if (!Array.isArray(result.capabilities) || !result.capabilities.length
      || (result.schemeId != null && result.schemeId !== this._schemePayload.id)) throw createLocalError(ui.conflict);
    const restoreVersion = this._payload.restoreVersion || 0;
    const cards = result.rules.map(rule => {
      const before = this.data.deleting ? rule.impact.before : rule.before;
      const after = this.data.deleting ? null : rule.after;
      const roles = this.data.deleting ? rule.impact.roles : result.roles.filter(person => person.ruleIds.includes(rule.id));
      return { id: rule.id, name: rule.name,
        before: this.sections(before, rule.delegation),
        after: this.data.deleting ? null : this.sections(after),
        roles: roles.map(item => ({ key: item.role + ':' + item.subjectId, name: item.name,
          personId: item.personId || '', assignmentId: item.role === 'user' ? item.subjectId : '',
          positionNotice: item.role === 'admin' ? ui.allocation.unknownRecipient : '',
          positions: item.role === 'admin' ? [] : [{ natureName: item.natureName || '', departmentName: item.departmentName || '',
            identityCategoryName: item.identityCategoryName || '', workGroupName: item.workGroupName || '' }] })) };
    });
    this.setData({ ready: true, restoreVersion, restoreTitle: restoreVersion ? ui.schemeVersion(restoreVersion) : '',
      schemeBlocked: false, blockedOperations: [], unified: this._state.unifiedIdentity === true, previewOnly: this._state.mode === 'shadow',
      impactText: ui.impactCount(result.peopleCount, result.roleCount), cards, labels: this.labels(result.capabilities) });
  },
  previewVersion: async function(event) {
    if (!this._active || this.data.busy || this.data.loading || !this._schemePayload) return;
    const version = Number(event.currentTarget.dataset.version);
    if (!this.data.versions.some(item => item.version === version && !item.blocked)) return;
    const request = orgSession.beginRequest(this, 'authorizationChangeWrite');
    const payload = Object.assign({}, this._schemePayload, { restoreVersion: version });
    // 切换版本立即撤销旧确认。任何失败都不能让原版本重新获得提交入口。
    this._payload = null;
    this.setData(Object.assign(emptyPreview(), { busy: true, restoring: true }));
    try {
      const result = await this.call('previewAuthorizationScheme', payload);
      if (!this._active || !orgSession.isRequestCurrent(this, request)) return;
      this._payload = payload; this.present(result);
      wx.pageScrollTo({ scrollTop: 0, duration: 0 });
    } catch (error) {
      if (this._active && orgSession.isRequestCurrent(this, request)) this.reportFailure(error, version, false);
    }
    finally { if (this._active && orgSession.isRequestCurrent(this, request)) this.setData({ busy: false, restoring: false }); }
  },
  confirm: async function() {
    if (!this._active || this.data.busy || !this._payload || !this.data.ready) return;
    if (this._activeOrgSnapshot && !orgSession.isCurrent(this._activeOrgSnapshot)) {
      this.reportFailure(createLocalError(feedback.roleUnavailable), 0, false);
      return;
    }
    const request = orgSession.beginRequest(this, 'authorizationChangeWrite');
    this.setData({ busy: true, notice: '' });
    try {
      await this.call(this.data.deletingDelegation ? 'deleteAuthorizationDelegation' : this.data.deleting ? 'deleteAuthorizationRules' : 'publishAuthorizationScheme',
        Object.assign({}, this._payload, { identityModel: 'unified' }));
      if (!this._active || !orgSession.isRequestCurrent(this, request)) return;
      this.leave(this.data.deleting ? ui.removedSuccess : ui.publishedSuccess);
    } catch (error) {
      if (this._active && orgSession.isRequestCurrent(this, request)) this.reportFailure(error, this.data.restoreVersion, true);
    } finally { if (this._active && orgSession.isRequestCurrent(this, request)) this.setData({ busy: false }); }
  },
  leave: function(message) {
    this.clear();
    const success = () => { if (message) showShortToast(message, 'success'); };
    const list = () => reLaunchTrustedRoute('/subpackages/org/pages/authorization/authorization', { success });
    const pages = typeof getCurrentPages === 'function' ? getCurrentPages() : null;
    if (pages && (pages.length < 2 || (this.data.missingTarget && pages[pages.length - 2].route !== 'subpackages/org/pages/authorization/authorization'))) list();
    else wx.navigateBack({ success, fail: list });
  },
  cancel: function() { if (this._active && !this.data.busy) this.leave(); }
});
