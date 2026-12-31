'use strict';
const { pageKeyboardBehavior } = require('../../../../utils/pageKeyboard');
const showActionIssue = require('../../package-resources/utils/actionFeedback');
const ui = require('../../../../locales/zh-CN/authorization');
const home = require('../../../../locales/zh-CN/home');
const editor = require('../../utils/authorizationEditor');
const presentation = require('../../utils/authorizationPresentation');
const { directoryGroups } = require('../../package-resources/utils/workGroupScope');
const { callFunction, getErrorText, createResultError } = require('../../../../utils/api');
const orgSession = require('../../../../utils/orgSession');
const { readCurrentAuthorizationAccess } = require('../../../../utils/authorizationAccess');
const { canOpenConfigurationCopy } = require('../../../../utils/authorizationEntryView');
const { getNavigationBarMetrics } = require('../../../../utils/navigationBarMetrics');
const { navigateToTrustedRoute } = require('../../../../utils/trustedNavigation');
const { formatDetailTime } = require('../../../../utils/dateTime');
const { normalizeOptions, roleTags } = require('../../package-resources/components/personnel-picker/personnelPickerModel');

Page({
  behaviors: [require('../../../../utils/operationEvents').use('!applySelection clear closeInspection confirmInspection filterAllocations onHide onResize onShow onUnload refreshCards refreshEffectiveGroups search toggleDelegations viewAllocationRole'), pageKeyboardBehavior],
  openOrganizationCopy: function() { navigateToTrustedRoute('/subpackages/org/pages/organizationCopy/organizationCopy'); },
  data: { ui, navTopPx: 0, heroTone: 'blue', tab: 'rules', tabs: [], loading: true, canManage: false, canInspectOthers: false,
    ready: false, canCopy: false, notice: '', keyword: '', cards: [], schemes: [], effective: [], inspecting: false, allocations: [], showRules: false,
    allocationFilters: {}, allocationFilterFields: [], moreAllocationFilters: false, allocationResultText: '', hasAllocationFilters: false, allocationPage: 1, allocationPages: 1, allocationPageText: '',
    previewOnly: false, expanded: {}, effectiveGroups: [], effectiveExpanded: {}, effectiveRange: 'granted', delegations: [], showDelegations: false,
    inspectionLabel: ui.ownRole, inspectionTags: [], picker: '', pickerOptions: [], pickerValue: [], candidateLoading: false, inspectionLoaded: false, inspectionUnavailable: false, inspectingOther: false, controlledEffective: [],
    selecting: false, selectedRules: {}, selectedCount: 0, selectedText: '', unified: false, schemePermissions: {} },
  onLoad: function(options) { this.setData({ navTopPx: getNavigationBarMetrics().totalHeight, tab: options && options.tab === 'schemes' ? 'schemes' : 'rules' }); },
  onResize: function() { this.setData({ navTopPx: getNavigationBarMetrics().totalHeight }); },
  onShow: function() {
    const state = orgSession.consume(this);
    if (state.changed) this.clear();
    this._active = true;
    this.setData({ heroTone: state.snapshot.role === 'admin' ? 'admin' : 'blue' });
    this.load();
  },
  onHide: function() { this.clear(true); },
  onUnload: function() { this.clear(); },
  clear: function(preserveNavigation) {
    this._active = false; orgSession.invalidateRequests(this); this._state = null; this._directory = null; this._allocationAssignments = null;
    this._inspectionTarget = null;
    this._inspectionView = null;
    if (!preserveNavigation) this._tabKeywords = {};
    this.setData({ tabs: [], tab: preserveNavigation ? this.data.tab : 'rules', notice: '', previewOnly: false,
      canManage: false, canInspectOthers: false, canManageDelegations: false, hasEditableAllocations: false, hasPublishedSchemes: false,
      hasAllocationFilters: false, allocationResultText: '', allocations: [], allocationFilters: {}, allocationFilterFields: [], moreAllocationFilters: false, allocationPage: 1, allocationPages: 1, allocationPageText: '', showRules: false,
      selecting: false, selectedRules: {}, selectedCount: 0, selectedText: '', unified: false,
      inspectionLabel: ui.ownRole, inspectionTags: [], picker: '', pickerOptions: [], pickerValue: [], candidateLoading: false, inspectionLoaded: false, inspectionUnavailable: false, inspectingOther: false, controlledEffective: [],
      ready: false, canCopy: false, keyword: preserveNavigation ? this.data.keyword : '',
      cards: [], schemes: [], schemePermissions: {}, effective: [], effectiveGroups: [],
      effectiveRange: preserveNavigation ? this.data.effectiveRange : 'granted', effectiveExpanded: {}, expanded: {}, inspecting: false, delegations: [], showDelegations: false });
  },
  load: async function() {
    orgSession.invalidateRequests(this);
    this._inspectionView = null;
    this._state = null;
    this._directory = null; this._allocationAssignments = null;
    const request = orgSession.beginRequest(this, 'authorization');
    readCurrentAuthorizationAccess().then(access => {
      if (this._active && orgSession.isRequestCurrent(this, request)) this.setData({ canCopy: canOpenConfigurationCopy(access) });
    }).catch(() => {});
    this.setData({ loading: true, ready: false, notice: '', tabs: [], previewOnly: false, canCopy: false,
      canManage: false, canInspectOthers: false, canManageDelegations: false, delegations: [], showDelegations: false,
      cards: [], schemes: [], schemePermissions: {}, expanded: {}, allocations: [], allocationFilterFields: [],
      effective: [], effectiveGroups: [], controlledEffective: [], inspecting: false, inspectionLoaded: false,
      picker: '', pickerOptions: [], pickerValue: [], candidateLoading: false,
      selecting: false, selectedRules: {}, selectedCount: 0, selectedText: '' });
    try {
      const management = await callFunction({ name: 'getAuthorizationManagement', data: {} });
      if (!this._active || !orgSession.isRequestCurrent(this, request)) return;
      if (management.status !== 'success') throw createResultError(management, ui.operationFailed);
      const directory = management.canManage === false ? { status: 'success', assignments: [], adminGrants: [] }
        : await callFunction({ name: 'getAuthorizationCandidates', data: {} });
      const results = [management, directory];
      if (!this._active || !orgSession.isRequestCurrent(this, request)) return;
      for (const result of results) if (result.status !== 'success') throw createResultError(result, ui.operationFailed);
      this._state = results[0]; this._directory = results[1];
      const canInspectOthers = management.canInspectOthers === true;
      if (!canInspectOthers || (management.unifiedIdentity && this._inspectionTarget && this._inspectionTarget.role === 'admin')) this._inspectionTarget = null;
      const tab = management.canManage === false ? 'effective' : this.data.tab;
      if (management.canManage === false) this._tabKeywords = {};
      this.setData({ canManage: management.canManage !== false, canInspectOthers, canManageDelegations: management.canManageDelegations === true,
        tabs: management.canManage === false ? ['effective'] : management.unifiedIdentity ? ['schemes', 'rules', 'effective'] : ['rules', 'schemes', 'effective'],
        tab, keyword: tab === this.data.tab ? this.data.keyword : '',
        inspectionLabel: this._inspectionTarget ? this.data.inspectionLabel : ui.ownRole, inspectingOther: !!this._inspectionTarget,
        inspectionTags: this._inspectionTarget ? this.data.inspectionTags : [],
        ready: true, previewOnly: results[0].mode === 'shadow',
        unified: management.unifiedIdentity === true,
        roleBindingOnly: management.roleBindingOnly === true,
        delegations: management.canManageDelegations ? (management.delegations || []).map(item => ({ id: item.id, name: item.name, enabledText: item.enabled ? ui.enabled : ui.disabled })) : [] });
      this.refreshCards();
      if (this.data.tab === 'effective') await this.inspect();
    } catch (error) {
      if (this._active && orgSession.isRequestCurrent(this, request)) this.setData({ notice: getErrorText(error, ui.operationFailed) });
    } finally {
      if (this._active && orgSession.isRequestCurrent(this, request)) this.setData({ loading: false });
    }
  },
  refreshCards: function() {
    const directory = this._directory;
    if (!this._state || !directory) return;
    const cache = this._allocationAssignments;
    if (!cache || cache.directory !== directory || cache.source !== directory.assignments) {
      const assignments = normalizeOptions(directory.assignments || [], 'assignment');
      this._allocationAssignments = { directory, source: directory.assignments,
        byKey: new Map(assignments.map(item => ['work:' + item.assignmentId, item])) };
    }
    const tabKeywords = this._tabKeywords || {};
    const keywordFor = tab => (this.data.tab === tab ? this.data.keyword : tabKeywords[tab] || '').trim().toLowerCase();
    const keyword = keywordFor('rules');
    const schemeKeyword = keywordFor('schemes');
    const dates = item => Object.assign({}, item, { recipientRows: item.recipientRows.map(recipient => {
      const assignment = this._allocationAssignments.byKey.get(recipient.key);
      return assignment ? Object.assign({}, recipient, { tags: roleTags(assignment) }) : recipient;
    }), startsAtText: item.policy.startsAt ? formatDetailTime(item.policy.startsAt) : '', endsAtText: item.policy.endsAt ? formatDetailTime(item.policy.endsAt) : '' });
    const allocations = presentation.allocationCards(this._state, this._directory, ui, keyword, this.data.allocationFilters);
    const page = presentation.allocationPage(allocations, this.data.allocationPage);
    const options = presentation.allocationOptions(this._state, this._directory, ui);
    const departmentId = this.data.allocationFilters.departmentId;
    if (departmentId) {
      const groups = directoryGroups(this._directory);
      options.workGroupId = options.workGroupId.filter(item => !item.id || (groups.get(item.id) || {}).departmentId === departmentId);
    }
    const filterLabels = { schemeId: ui.allocation.filterRole, application: ui.allocation.filterApplication, state: ui.allocation.filterState, scope: ui.allocation.filterScope, effect: ui.allocation.filterEffect, natureId: ui.nature, departmentId: ui.department, identityCategoryId: ui.identityCategory, workGroupId: ui.workGroup };
    // 先按原顺序区分常用和高级条件，再去掉只有“全部”的行。
    const allocationFilterFields = Object.keys(filterLabels).map((key, index) => ({
      key, label: filterLabels[key], options: options[key], more: index > 3,
      index: Math.max(0, options[key].findIndex(item => item.id === this.data.allocationFilters[key]))
    })).filter(field => field.options.length > 1);
    this.setData({ allocationFilterFields,
      allocationResultText: ui.allocation.resultCount(allocations.length, this._state.rules.length), hasAllocationFilters: Object.values(this.data.allocationFilters).some(Boolean),
      hasPublishedSchemes: this._state.schemes.some(item => item.publishedVersion && item.publishedCapabilities.length),
      hasEditableAllocations: this._state.rules.some(item => item.canEdit !== false),
      allocations: page.rows.map(dates), allocationPage: page.currentPage,
      allocationPages: page.totalPages, allocationPageText: ui.unified.permissionPage(page.currentPage, page.totalPages),
      cards: this.data.showRules ? presentation.ruleCards(this._state.rules, this._directory, this._state.catalog, ui, keyword).map(item => Object.assign({}, item, { summaryLabels: item.capabilityLabels.slice(0, 3), capabilityCountText: ui.effectiveCount(item.capabilityLabels.length) })) : [],
      emptySchemesText: schemeKeyword && this._state.schemes.length ? home.text.noMatchingResults : ui.noSchemes,
      schemes: this._state.schemes.filter(item => item.name.toLowerCase().includes(schemeKeyword)).map(item => Object.assign({}, item, {
        versionText: item.publishedVersion ? ui.schemeVersion(item.publishedVersion) : ui.draft,
        countText: ui.effectiveCount((item.publishedVersion ? item.publishedCapabilities : item.capabilities).length),
        draftRestrictedLabels: (item.draftRestrictedCapabilities || []).map(key => ({ key, label: presentation.capabilityLabel(key, this._state.catalog, ui) })) })) });
  },
  search: function(event) {
    if (!this._state) return;
    const keyword = event.detail.value;
    if (this.data.tab === 'effective') {
      this.setData({ keyword, effectiveGroups: presentation.inspectionGroups(this.data.effective, this._state.catalog, ui, this.data.effectiveRange, keyword) });
      return;
    }
    this.setData({ keyword, allocationPage: this.data.tab === 'rules' ? 1 : this.data.allocationPage, selectedRules: {}, selectedCount: 0, selectedText: ui.selectedRules(0) });
    this.refreshCards();
  },
  filterAllocations: function(event) {
    const key = event.currentTarget.dataset.key;
    const field = this.data.allocationFilterFields.find(item => item.key === key);
    const option = field && field.options[Number(event.detail.value)];
    if (!option) return;
    const allocationFilters = { ...this.data.allocationFilters, [key]: option.id };
    if (key === 'departmentId' && option.id && allocationFilters.workGroupId) {
      const group = directoryGroups(this._directory).get(allocationFilters.workGroupId);
      if (!group || group.departmentId !== option.id) delete allocationFilters.workGroupId;
    }
    this.setData({ allocationFilters, allocationPage: 1, selectedRules: {}, selectedCount: 0, selectedText: ui.selectedRules(0) });
    this.refreshCards();
  },
  toggleAllocationFilters: function() { this.setData({ moreAllocationFilters: !this.data.moreAllocationFilters }); },
  clearAllocationFilters: function() { this.setData({ allocationFilters: {}, keyword: '', allocationPage: 1, selectedRules: {}, selectedCount: 0, selectedText: ui.selectedRules(0) }); this.refreshCards(); },
  changeAllocationPage: function(event) {
    this.setData({ allocationPage: this.data.allocationPage + Number(event.currentTarget.dataset.direction), selectedRules: {}, selectedCount: 0, selectedText: ui.selectedRules(0) });
    this.refreshCards();
  },
  viewAllocationRole: function(event) {
    const id = event.currentTarget.dataset.id;
    this.setData({ tab: 'schemes', keyword: '', expanded: { ['scheme:' + id]: true } });
    this.refreshCards();
  },
  refreshEffectiveGroups: function() {
    this.setData({ effectiveGroups: presentation.inspectionGroups(this.data.effective, this._state && this._state.catalog || [], ui, this.data.effectiveRange, this.data.keyword) });
  },
  selectEffectiveRange: function(event) {
    const range = event.currentTarget.dataset.range;
    if (!['granted', 'all'].includes(range)) return;
    this.setData({ effectiveRange: range, effectiveExpanded: {} }); this.refreshEffectiveGroups();
  },
  toggleEffectiveGroup: function(event) {
    const key = event.currentTarget.dataset.key;
    this.setData({ effectiveExpanded: Object.assign({}, this.data.effectiveExpanded, { [key]: !this.data.effectiveExpanded[key] }) });
  },
  toggleSelection: function() {
    this.setData({ selecting: !this.data.selecting, selectedRules: {}, selectedCount: 0, selectedText: ui.selectedRules(0) });
  },
  toggleRules: function() { this.setData({ showRules: !this.data.showRules, selecting: false, selectedRules: {}, selectedCount: 0 }); this.refreshCards(); },
  selectRule: function(event) {
    if (!this.data.selecting) return;
    const id = event.currentTarget.dataset.id;
    const visible = this.data.showRules ? this.data.cards : this.data.allocations;
    if (!visible.some(item => item.id === id && item.canEdit !== false)) return showActionIssue('changed');
    const selected = Object.assign({}, this.data.selectedRules);
    if (selected[id]) delete selected[id]; else selected[id] = true;
    this.applySelection(selected);
  },
  applySelection: function(selected) {
    const count = Object.keys(selected).length;
    this.setData({ selectedRules: selected, selectedCount: count, selectedText: ui.selectedRules(count) });
  },
  selectShown: function() {
    const visible = this.data.showRules ? this.data.cards : this.data.allocations;
    const selected = Object.fromEntries(Object.entries(this.data.selectedRules).filter(([id]) => visible.some(item => item.id === id && item.canEdit !== false)));
    visible.filter(item => item.canEdit !== false).forEach(item => { selected[item.id] = true; });
    this.applySelection(selected);
  },
  clearSelection: function() { this.applySelection({}); },
  deleteSelected: function() {
    const visible = this.data.showRules ? this.data.cards : this.data.allocations;
    const ids = Object.keys(this.data.selectedRules).filter(id => visible.some(item => item.id === id && item.canEdit !== false));
    if (!ids.length) return;
    navigateToTrustedRoute('/subpackages/org/pages/authorizationChanges/authorizationChanges?kind=delete&ids=' + encodeURIComponent(JSON.stringify(ids)));
  },
  switchTab: function(event) {
    const tab = event.currentTarget.dataset.tab;
    if (!this.data.ready || this.data.loading || !this.data.tabs.includes(tab) || tab === this.data.tab) return;
    if (!this._tabKeywords) this._tabKeywords = {};
    this._tabKeywords[this.data.tab] = this.data.keyword;
    this._inspectionView = null;
    this.setData({ tab, keyword: this._tabKeywords[tab] || '', notice: '', selecting: false,
      picker: '', pickerOptions: [], pickerValue: [], candidateLoading: false, inspecting: false,
      selectedRules: {}, selectedCount: 0, selectedText: ui.selectedRules(0) });
    if (tab === 'effective') return this.inspect();
    this.refreshCards();
  },
  toggleDetails: function(event) {
    const id = event.currentTarget.dataset.id;
    const isOpen = !this.data.expanded[id];
    const patch = { expanded: Object.assign({}, this.data.expanded, { [id]: isOpen }) };
    const separator = id.indexOf(':');
    const kind = id.slice(0, separator);
    if (isOpen && ['published', 'draft'].includes(kind) && !this.data.schemePermissions[id]) {
      const role = this._state.schemes.find(item => item.id === id.slice(separator + 1));
      if (role) {
        const source = kind === 'published' ? role.publishedCapabilities : role.capabilities;
        const capabilities = Array.isArray(source) ? source : [];
        const businesses = editor.permissionGroups({ catalog: this._state.catalog, capabilities, copy: ui, kind: 'scheme',
          unified: this.data.unified, readOnly: true });
        const missing = !Array.isArray(source) || capabilities.some(key => !this._state.catalog.some(definition => definition.key === key));
        const emptyText = missing ? ui.unavailableReference : !capabilities.length ? ui.unified.permissionNoSelected : '';
        patch.schemePermissions = Object.assign({}, this.data.schemePermissions, { [id]: { businesses, emptyText } });
      }
    }
    this.setData(patch);
  },
  togglePermissionModule: function(event) {
    const key = event.currentTarget.dataset.key;
    this.setData({ expanded: Object.assign({}, this.data.expanded, { [key]: !this.data.expanded[key] }) });
  },
  toggleDelegations: function() { this.setData({ showDelegations: !this.data.showDelegations }); },
  edit: function(event) {
    const kind = event.currentTarget.dataset.kind || (this.data.tab === 'schemes' ? 'scheme' : 'rule');
    const id = event.currentTarget.dataset.id;
    navigateToTrustedRoute('/subpackages/org/pages/authorizationEditor/authorizationEditor?kind=' + encodeURIComponent(kind)
      + (id ? '&id=' + encodeURIComponent(id) : '') + (event.currentTarget.dataset.copy ? '&duplicate=1' : '')
      + (event.currentTarget.dataset.advanced ? '&advanced=1' : ''));
  },
  changes: function(event) {
    const id = event.currentTarget.dataset.id;
    const kind = event.currentTarget.dataset.kind;
    navigateToTrustedRoute('/subpackages/org/pages/authorizationChanges/authorizationChanges?kind=' + encodeURIComponent(kind) + '&id=' + encodeURIComponent(id));
  },
  ownInspection: function() {
    this._inspectionTarget = null;
    return this.inspect();
  },
  openInspection: async function(event) {
    const role = event.currentTarget.dataset.role;
    if (this.data.candidateLoading || !['user', 'admin'].includes(role)) return;
    if (!this._active || !this.data.ready) return;
    if (!this.data.canInspectOthers || (this.data.unified && role === 'admin')) return showActionIssue('forbidden');
    const request = orgSession.beginRequest(this, 'authorizationInspectionCandidates');
    const view = this._inspectionView || (this._inspectionView = {});
    const current = () => this._active && view === this._inspectionView && orgSession.isRequestCurrent(this, request);
    this.setData({ candidateLoading: true, notice: '' });
    try {
      const result = await callFunction({ name: 'getAuthorizationCandidates', data: { purpose: 'inspection' } });
      if (!current()) return;
      if (result.status !== 'success') throw createResultError(result, ui.operationFailed);
      const options = presentation.personnelOptions(result, role);
      const target = this._inspectionTarget;
      this.setData({ picker: role, pickerOptions: options, pickerValue: target && target.role === role
        ? options.filter(item => (role === 'user' ? item.assignmentId : item.adminGrantId) === target.subjectId) : [] });
    } catch (error) {
      if (current()) {
        this.setData({ notice: getErrorText(error, ui.operationFailed) });
        showActionIssue(error && error.code === 'authorization_forbidden' ? 'forbidden' : 'read');
      }
    } finally {
      if (current()) this.setData({ candidateLoading: false });
    }
  },
  closeInspection: function() { this.setData({ picker: '', pickerOptions: [], pickerValue: [] }); },
  confirmInspection: function(event) {
    const role = this.data.picker;
    if (!this._active || !role) return;
    const keys = event.detail && event.detail.keys;
    const options = this.data.pickerOptions;
    const selected = Array.isArray(keys) && keys.length === 1 && options.find(item => (role === 'user' ? item.assignmentId : item.adminGrantId) === keys[0]);
    this.closeInspection();
    if (Array.isArray(keys) && !keys.length) return this.ownInspection();
    if (!selected) return showActionIssue('changed');
    if (!this.data.canInspectOthers) return showActionIssue('forbidden');
    this._inspectionTarget = { role, subjectId: role === 'user' ? selected.assignmentId : selected.adminGrantId };
    const structured = role === 'user' && (selected.department || selected.identity || selected.workGroup)
      && (!selected.assignmentLabel || selected.assignmentLabel === presentation.assignmentLabel({
        identityCategoryName: selected.identity, departmentName: selected.department, workGroupName: selected.workGroup
      }));
    if (structured) {
      const assignment = normalizeOptions(options, 'assignment').find(item => item.assignmentId === selected.assignmentId);
      if (assignment) return this.inspect(selected.name || ui.unnamed, roleTags(assignment));
    }
    const detail = role === 'user' ? [selected.natureName, selected.assignmentLabel] : [ui.adminGrants];
    return this.inspect([selected.name].concat(detail).filter(Boolean).join(' · '), []);
  },
  inspect: async function(label, tags) {
    if (!this._active || !this.data.ready) return;
    if (this._inspectionTarget && !this.data.canInspectOthers) return showActionIssue('forbidden');
    const request = orgSession.beginRequest(this, 'authorizationInspection');
    const view = {};
    this._inspectionView = view;
    const current = () => this._active && view === this._inspectionView && orgSession.isRequestCurrent(this, request);
    this.setData({ inspecting: true, inspectionLoaded: false, inspectingOther: !!this._inspectionTarget, candidateLoading: false,
      inspectionTags: this._inspectionTarget ? (tags || this.data.inspectionTags) : [],
      inspectionLabel: this._inspectionTarget ? (typeof label === 'string' ? label : this.data.inspectionLabel) : ui.ownRole,
      effective: [], effectiveGroups: [], effectiveExpanded: {}, controlledEffective: [], notice: '' });
    try {
      const result = await callFunction({ name: 'getEffectiveAuthorization', data: this._inspectionTarget || {} });
      if (!current()) return;
      if (result.status !== 'success') throw createResultError(result, ui.operationFailed);
      this.setData({ inspectionLoaded: true, inspectionUnavailable: result.capabilities.some(item => !['granted', 'blocked', 'not_granted'].includes(item.grantState)), controlledEffective: result.capabilities.filter(item => item.systemControlled && item.rules && item.rules.length).map(item => presentation.capabilityLabel(item.capability, this._state.catalog, ui)), effective: result.capabilities.map(item => Object.assign({}, item, {
        label: presentation.capabilityLabel(item.capability, this._state.catalog, ui),
        statusText: presentation.permissionStatus(item, ui),
        rules: (item.rules || []).map(rule => Object.assign({}, rule, { sections: presentation.policySections(Object.assign({}, rule, { fields: rule.displayFields || [], capabilities: [item.capability], fieldLabels: result.fieldLabels }), result.scopeDirectory || {}, this._state.catalog, ui),
          startsAtText: rule.startsAt ? formatDetailTime(rule.startsAt) : '', endsAtText: rule.endsAt ? formatDetailTime(rule.endsAt) : '' }))
      })) });
      this.refreshEffectiveGroups();
    } catch (error) {
      if (current()) {
        this.setData({ notice: getErrorText(error, ui.operationFailed) });
        showActionIssue(error && error.code === 'authorization_forbidden' ? 'forbidden' : 'read');
      }
    } finally {
      if (current()) this.setData({ inspecting: false });
    }
  }
});
