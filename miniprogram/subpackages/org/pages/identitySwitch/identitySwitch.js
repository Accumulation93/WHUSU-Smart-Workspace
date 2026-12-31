const { pageKeyboardBehavior } = require('../../../../utils/pageKeyboard');
const localeCopy = require('../../package-resources/locales/zh-CN/generated/subpackages/org/pages/identitySwitch/identitySwitch');
const { getErrorText } = require('../../../../utils/api');
const appToast = require('../../../../utils/appToast');
const authContext = require('../../../../utils/authContext');
const contextRouteGuard = require('../../package-resources/utils/contextRouteGuard');
const orgSession = require('../../../../utils/orgSession');
const { getNavigationBarMetrics } = require('../../../../utils/navigationBarMetrics');
const portalCopy = require('../../../../locales/zh-CN/portal');
const feedbackCopy = require('../../../../locales/zh-CN/requestFeedback');
const showActionIssue = require('../../package-resources/utils/actionFeedback');

function normalizeText(value) {
  return String(value || '').trim();
}

function decorateOrganizations(organizations, currentOrganizationId, draftOrganizationId, keyword) {
  const query = normalizeText(keyword).toLowerCase();
  return (organizations || []).filter(function(item) {
    return !query || normalizeText(item.name).toLowerCase().indexOf(query) >= 0;
  }).map(function(item) {
    return Object.assign({}, item, {
      name: item.accountType === 'super_admin' ? portalCopy.workContext.superAdmin : item.name,
      accountTypeLabel: item.accountType === 'user' ? portalCopy.workContext.user : '',
      current: item.id === currentOrganizationId,
      selected: item.id === draftOrganizationId
    });
  });
}

function decorateWorkContexts(workContexts, draftOrganizationId, selection) {
  const applicable = (workContexts || []).filter(function(item) {
    return normalizeText(item.organizationId) === normalizeText(draftOrganizationId);
  }).map(function(item) {
    return Object.assign({}, item, {
      current: selection.organizationId === draftOrganizationId
        && selection.contextId === item.contextId,
      roleLabel: item.role === 'admin' ? localeCopy.copy_e0b24e2033 : localeCopy.copy_6db7a44985,
      scopeLabel: item.scope === 'global' ? localeCopy.copy_e3eb24175c : ''
    });
  });
  return {
    assignments: applicable.filter(function(item) { return item.role !== 'admin' || item.accountType === 'super_admin'; }),
    admins: applicable.filter(function(item) { return item.role === 'admin' && item.accountType !== 'super_admin'; })
  };
}

function organizationPanel(organizations, workContexts, selection, draftOrganizationId, keyword) {
  const showOrganizationSearch = organizations.length > 6;
  const organizationKeyword = showOrganizationSearch ? String(keyword || '') : '';
  const filteredOrganizations = decorateOrganizations(
    organizations, selection.organizationId, draftOrganizationId, organizationKeyword
  );
  const selected = filteredOrganizations.find(function(item) { return item.selected; });
  const groups = selected ? decorateWorkContexts(workContexts, draftOrganizationId, selection)
    : { assignments: [], admins: [] };
  return {
    showOrganizationSearch,
    organizationKeyword,
    filteredOrganizations,
    draftOrganizationId,
    draftOrganizationVisible: !!selected,
    draftOrganizationName: selected ? selected.name : '',
    assignmentContexts: groups.assignments,
    adminContexts: groups.admins
  };
}

Page({
  behaviors: [require('../../../../utils/operationEvents').use('clearOrganizationSearch loadCatalog onContextTap onLoad onOrganizationTap'), pageKeyboardBehavior],
  data: {
    localeCopy,
    navigationTitle: localeCopy.navigationTitle,
    navTopPx: 0,
    heroTone: 'blue',
    organizations: [],
    filteredOrganizations: [],
    workContexts: [],
    assignmentContexts: [],
    adminContexts: [],
    selection: {
      organizationId: '',
      contextId: ''
    },
    currentOrganizationName: '',
    currentContextName: '',
    draftOrganizationId: '',
    draftOrganizationName: '',
    draftOrganizationVisible: false,
    organizationKeyword: '',
    showOrganizationSearch: false,
    retryLabel: feedbackCopy.retryAction,
    catalogFailed: false,
    loading: true,
    switchingContextId: '',
    errorText: '',
    skeletonRows: [1, 2, 3]
  },

  onLoad() {
    this.setData({
      navTopPx: getNavigationBarMetrics().totalHeight,
      heroTone: orgSession.getSnapshot().role === 'admin' ? 'admin' : 'blue'
    });
    this._active = true;
    this.applyCatalog({
      organizations: authContext.getOrganizations(),
      workContexts: authContext.getWorkContexts(),
      selection: authContext.getSelection()
    });
  },

  onShow() {
    const consumed = orgSession.consume(this);
    if (consumed.changed) {
      orgSession.invalidateRequests(this);
      this.applyCatalog({ selection: { organizationId: '', contextId: '' } });
    }
    this.setData({ heroTone: orgSession.getSnapshot().role === 'admin' ? 'admin' : 'blue' });
    this.loadCatalog();
  },

  onHide() {
    orgSession.invalidateRequests(this);
  },

  onUnload() {
    this._active = false;
    orgSession.invalidateRequests(this);
  },

  onResize() {
    this.setData({ navTopPx: getNavigationBarMetrics().totalHeight });
  },

  applyCatalog(catalog) {
    const organizations = Array.isArray(catalog.organizations) ? catalog.organizations : [];
    const workContexts = Array.isArray(catalog.workContexts) ? catalog.workContexts : [];
    const selection = catalog.selection || authContext.getSelection();
    const currentOrganization = organizations.find(function(item) {
      return item.id === selection.organizationId;
    }) || null;
    const currentContext = workContexts.find(function(item) {
      return item.contextId === selection.contextId;
    }) || null;
    const previousDraft = this.data.draftOrganizationId;
    const draftOrganizationId = organizations.some(function(item) {
      return item.id === previousDraft;
    }) ? previousDraft : (selection.organizationId || (organizations[0] && organizations[0].id) || '');
    this.setData(Object.assign({
      organizations,
      workContexts,
      selection,
      currentOrganizationName: currentOrganization ? currentOrganization.name : '',
      currentContextName: currentContext ? currentContext.name : ''
    }, organizationPanel(organizations, workContexts, selection, draftOrganizationId, this.data.organizationKeyword)));
  },

  async loadCatalog(options) {
    const request = orgSession.beginRequest(this, 'identityCatalog');
    const switchError = options && options.switchError;
    this.setData({ loading: true, errorText: switchError || '', catalogFailed: false });
    try {
      const catalog = await authContext.refreshCatalog();
      if (!orgSession.isRequestCurrent(this, request)) return;
      this.applyCatalog(catalog);
    } catch (error) {
      if (!orgSession.isRequestCurrent(this, request)) return;
      const errorText = getErrorText(error, localeCopy.copy_05644ca9d3);
      this.setData({ errorText, catalogFailed: true });
      if (errorText && !switchError) showActionIssue('read');
    } finally {
      if (this._active && orgSession.isRequestCurrent(this, request)) {
        this.setData({ loading: false });
      }
    }
  },

  updateOrganizationPanel(organizationId, keyword) {
    if (this.data.switchingContextId) return;
    this.setData(organizationPanel(
      this.data.organizations, this.data.workContexts, this.data.selection, organizationId, keyword
    ));
  },

  onOrganizationSearch(e) {
    this.updateOrganizationPanel(this.data.draftOrganizationId, e.detail.value);
  },

  clearOrganizationSearch() {
    this.updateOrganizationPanel(this.data.draftOrganizationId, '');
  },

  onOrganizationTap(e) {
    if (this.data.switchingContextId) return;
    const organizationId = normalizeText(e.currentTarget.dataset.id);
    if (!this.data.filteredOrganizations.some(function(item) { return item.id === organizationId; })) return;
    this.setData(Object.assign({ errorText: '' }, organizationPanel(
      this.data.organizations, this.data.workContexts, this.data.selection, organizationId, this.data.organizationKeyword
    )));
  },

  async onContextTap(e) {
    if (this.data.switchingContextId || !this.data.draftOrganizationVisible) return;
    const contextId = normalizeText(e.currentTarget.dataset.id);
    if (!contextId || !this.data.draftOrganizationId) return;
    const targetContext = this.data.workContexts.find(function(item) {
      return normalizeText(item.contextId) === contextId;
    });
    if (!targetContext
      || normalizeText(targetContext.organizationId) !== normalizeText(this.data.draftOrganizationId)) {
      this.setData({ errorText: feedbackCopy.referenceChanged });
      showActionIssue('changed');
      return;
    }
    if (this.data.selection.organizationId === this.data.draftOrganizationId
      && this.data.selection.contextId === contextId) {
      wx.navigateBack({
        fail: () => {
          if (this._active) contextRouteGuard.finishSwitch();
        }
      });
      return;
    }
    const request = orgSession.beginRequest(this, 'identityActivation');
    this.setData({ switchingContextId: contextId, errorText: '' });
    try {
      await authContext.activateContext(contextId);
      orgSession.invalidateRequests(this);
      this._active = false;
      contextRouteGuard.finishSwitch();
    } catch (error) {
      if (!orgSession.isRequestCurrent(this, request)) return;
      const status = error && error.status;
      const deniedOrg = status === 'org_access_denied';
      const deniedRole = status === 'context_forbidden';
      const errorText = deniedOrg ? feedbackCopy.organizationUnavailable
        : deniedRole ? feedbackCopy.referenceChanged : getErrorText(error, feedbackCopy.writeResultUnknown);
      if (!errorText) return;
      appToast.showModal({
        title: errorText === feedbackCopy.writeResultUnknown ? feedbackCopy.unknownTitle : feedbackCopy.incompleteTitle,
        content: errorText,
        showCancel: false
      });
      if (deniedOrg || deniedRole) {
        // 即便重新读取失败，也不能继续点击服务端已明确拒绝的岗位或组织。
        const orgId = targetContext.organizationId;
        this.applyCatalog({
          organizations: this.data.organizations.filter(item => !deniedOrg || item.id !== orgId),
          workContexts: this.data.workContexts.filter(item => deniedOrg
            ? item.organizationId !== orgId : item.contextId !== contextId),
          selection: this.data.selection
        });
        await this.loadCatalog({ switchError: errorText });
      } else {
        this.setData({ errorText });
      }
    } finally {
      if (this._active) this.setData({ switchingContextId: '' });
    }
  }
});
