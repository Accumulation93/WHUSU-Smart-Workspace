'use strict';
const ui = require('../../../../locales/zh-CN/authorization');
const relations = require('../../../../locales/zh-CN/identityNatureRelations');
const { callFunction, getErrorText, showShortToast, createResultError, createLocalError } = require('../../../../utils/api');
const orgSession = require('../../../../utils/orgSession');
const { readCurrentAuthorizationAccess } = require('../../../../utils/authorizationAccess');
const { configurationCopyBatchOptions } = require('../../../../utils/authorizationEntryView');
const { getNavigationBarMetrics } = require('../../../../utils/navigationBarMetrics');
const { formatDetailTime } = require('../../../../utils/dateTime');
const { describeConfiguration, copiedConfigurationDestination } = require('../../utils/organizationCopyPresentation');
const { navigateToTrustedRoute } = require('../../../../utils/trustedNavigation');
const text = ui.configurationCopy, batchText = text.batch;
function keyOf(item) { return item.kind + ':' + (item.sourceRecordId || item.id); }
function requestId() { return 'mini-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2); }
function matches(values, query) { return values.some(value => String(value || '').toLowerCase().includes(query)); }
function displayItem(item) {
  const preview = describeConfiguration(item.kind, item.activation ? item.activation.payload : item.payload, ui);
  return Object.assign({}, item, { name: item.name || preview.name, key: keyOf(item), kindName: ui.resources[item.kind],
    venueName: item.venueName || item.payload && item.payload.sourceVenueName || '', preview });
}
function displayBatch(item) {
  return Object.assign({}, item, { stateText: batchText[item.state] || '', countText: batchText.itemCount((item.items || []).length),
    createdAtText: item.createdAt ? formatDetailTime(item.createdAt) : '', expanded: false, items: (item.items || []).map(displayItem),
    targetOrganizations: (item.targetOrganizations || []).map(org => Object.assign({}, org, { stateText: batchText[org.state] || '' })) });
}
Page({
  data: { ui, text, batchText, relations, navTopPx: 0, tone: 'blue', tabs: [], tab: 'source', items: [], groups: [], organizations: [],
    visibleOrganizations: [], query: '', organizationQuery: '', selectedOnly: false, next: '', selectedCount: 0, selectedText: '', targetCount: 0, targetText: '', maxItems: 100, maxTargets: 100,
    sharing: false, shareItems: [], ready: false, loading: false, busy: false, notice: '', batchDraft: null, detailItems: [], detailReady: false, complete: false,
    picker: null, pickerOptions: [], pickerValue: [], confirmation: null, confirmationDanger: false, confirmationText: '', previewReady: false,
    identityPreviews: [], status: '', statuses: [], statusIndex: 0, needsActivation: false },
  onLoad: function() { this.setData({ navTopPx: getNavigationBarMetrics().totalHeight }); this.resetPrivate(); },
  onResize: function() { this.setData({ navTopPx: getNavigationBarMetrics().totalHeight }); },
  onShow: function() {
    const state = orgSession.consume(this);
    if (state.changed) { this.clear(); this._resumeDraft = null; }
    this._active = true; this.setData({ tone: state.snapshot.role === 'admin' ? 'admin' : 'blue' });
    const resume = this._resumeDraft; this._resumeDraft = null;
    if (resume) this.openDraft(resume); else this.load();
  },
  onHide: function() { this._resumeDraft = this._batch ? { id: this._batch.id, legacy: !!this._batch.legacy } : null; this.clear(); },
  onUnload: function() { this.clear(); },
  resetPrivate: function() { this._allItems = []; this._selected = {}; this._targets = {}; this._requestIds = {}; this._editors = []; this._batch = null; this._pending = null; this._writeRecovery = null; this._shareRequest = null; this._previewToken = null; },
  clear: function() {
    this._active = false; orgSession.invalidateRequests(this); this.resetPrivate();
    this.setData({ items: [], groups: [], organizations: [], visibleOrganizations: [], next: '', query: '', organizationQuery: '', selectedOnly: false,
      selectedCount: 0, selectedText: batchText.selectedItems(0), targetCount: 0, targetText: batchText.selectedOrganizations(0), sharing: false, shareItems: [],
      ready: false, loading: false, busy: false, notice: '', batchDraft: null, detailItems: [], detailReady: false, complete: false,
      picker: null, pickerOptions: [], pickerValue: [], confirmation: null, previewReady: false, identityPreviews: [], status: '', statusIndex: 0 });
  },
  locked: function() { return this.data.busy || this.data.loading || !!this.data.confirmation; },
  current: function(request) { return this._active && orgSession.isRequestCurrent(this, request); },
  call: async function(name, data) { const result = await callFunction({ name, data }); if (result.status !== 'success') throw createResultError(result, ui.operationFailed); return result; },
  load: async function(more) {
    more = more === true;
    const request = orgSession.beginRequest(this, 'configurationCopy'); this.setData({ loading: true, ready: false, notice: '' });
    try {
      const access = await readCurrentAuthorizationAccess(); if (!this.current(request)) return;
      const options = configurationCopyBatchOptions(access, this.data.tab); this.setData({ tabs: options.tabs, tab: options.tab });
      if (!options.tab) throw createLocalError(ui.forbidden);
      let after = more ? this.data.next : '', result, received = [];
      const cursors = new Set();
      do {
        if (cursors.has(after)) throw createLocalError(ui.operationFailed);
        cursors.add(after);
        result = await this.call('getOrganizationConfigurationBatchWorkspace', { tab: options.tab, after });
        if (!this.current(request)) return;
        received = received.concat(result.items || []); after = result.next || '';
      } while (after);
      const items = received.map(item => options.tab === 'source' ? displayItem(item) : displayBatch(item));
      if (options.tab !== 'source') items.sort((a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || '')) || a.id.localeCompare(b.id));
      this._allItems = more ? this._allItems.concat(items) : items;
      if (options.tab === 'source') { const valid = new Set(this._allItems.map(keyOf)); Object.keys(this._selected).forEach(key => { if (!valid.has(key)) delete this._selected[key]; }); }
      this.setData({ organizations: result.organizations || [], next: result.next || '', ready: true,
        maxItems: result.maxItems || this.data.maxItems, maxTargets: result.maxTargets || this.data.maxTargets,
        statuses: [{ id: '', name: batchText.allStatuses }].concat(['available', 'draft', 'applied', 'revoked'].map(id => ({ id, name: batchText[id] }))) });
      this.renderList();
    } catch (error) { if (this.current(request)) this.setData({ notice: getErrorText(error, ui.operationFailed) }); }
    finally { if (this.current(request)) this.setData({ loading: false }); }
  },
  renderList: function() {
    const query = this.data.query.trim().toLowerCase();
    if (this.data.tab === 'source') {
      const groups = [], byKind = {};
      this._allItems.forEach(item => {
        if (!matches([item.name, item.kindName, item.venueName, item.payload && item.payload.sourceVenueName], query) || (this.data.selectedOnly && !this._selected[keyOf(item)])) return;
        if (!byKind[item.kind]) { byKind[item.kind] = { id: item.kind, name: item.kindName, items: [] }; groups.push(byKind[item.kind]); }
        byKind[item.kind].items.push(Object.assign({}, item, { selected: !!this._selected[keyOf(item)] }));
      });
      groups.forEach(group => { group.allSelected = group.items.every(item => item.selected); group.countText = batchText.itemCount(group.items.length); });
      const count = Object.keys(this._selected).length; this.setData({ groups, selectedCount: count, selectedText: batchText.selectedItems(count) });
    } else this.setData({ items: this._allItems.filter(item => {
      const statusMatches = !this.data.status || (this.data.tab === 'outgoing'
        ? this.data.status === 'revoked' ? !item.enabled : (item.targetOrganizations || []).some(org => org.state === this.data.status)
        : item.state === this.data.status);
      return statusMatches && matches([item.sourceOrganizationName].concat((item.targetOrganizations || []).map(org => org.name), item.items.map(value => value.name)), query);
    }).map(item => Object.assign({}, item, { stateText: this.data.tab === 'outgoing' ? item.enabled ? batchText.sharing : batchText.revoked : item.stateText })) });
  },
  search: function(event) { if (this.locked()) return; this.setData({ query: event.detail.value }); this.renderList(); },
  changeStatus: function(event) { if (this.locked()) return; const index = Number(event.detail.value), value = this.data.statuses[index]; if (value) { this.setData({ status: value.id, statusIndex: index }); this.renderList(); } },
  toggleSelectedOnly: function() { if (this.locked()) return; this.setData({ selectedOnly: !this.data.selectedOnly }); this.renderList(); },
  toggleItem: function(event) {
    if (this.locked() || !this.data.ready) return; const key = event.currentTarget.dataset.key;
    if (!this._allItems.some(item => keyOf(item) === key)) return;
    if (this._selected[key]) delete this._selected[key]; else this._selected[key] = true; this.renderList();
  },
  selectVisible: function(event) {
    if (this.locked() || !this.data.ready || this.data.next) return; const kind = event.currentTarget.dataset.kind, clear = event.currentTarget.dataset.clear;
    this.data.groups.filter(group => !kind || group.id === kind).forEach(group => group.items.forEach(item => { if (clear) delete this._selected[keyOf(item)]; else this._selected[keyOf(item)] = true; })); this.renderList();
  },
  clearSelection: function() { if (this.locked()) return; this._selected = {}; this.renderList(); },
  more: function() { if (!this.locked() && this.data.ready && this.data.next) this.load(true); },
  changeTab: function(event) { const tab = event.currentTarget.dataset.tab; if (this.locked() || !this.data.tabs.includes(tab)) return; this.clear(); this._active = true; this.setData({ tab }); this.load(); },
  startShare: function(event) {
    if (this.locked() || !this.data.ready) return; const key = event && event.currentTarget && event.currentTarget.dataset.key;
    const selected = this._allItems.filter(item => key ? keyOf(item) === key : this._selected[keyOf(item)]);
    if (!selected.length) { this.setData({ notice: batchText.chooseItems }); return; }
    if (selected.length > this.data.maxItems) { this.setData({ notice: batchText.itemLimit(this.data.maxItems) }); return; }
    this._targets = {}; this._shareRequest = null; this.setData({ sharing: true, shareItems: selected, organizationQuery: '', targetCount: 0, targetText: batchText.selectedOrganizations(0), notice: '' });
    this.renderOrganizations(); wx.pageScrollTo({ scrollTop: 0, duration: 0 });
  },
  renderOrganizations: function() { const query = this.data.organizationQuery.trim().toLowerCase(), count = Object.keys(this._targets).length;
    this.setData({ visibleOrganizations: this.data.organizations.filter(org => matches([org.name], query)).map(org => Object.assign({}, org, { selected: !!this._targets[org.id] })), targetCount: count, targetText: batchText.selectedOrganizations(count) }); },
  searchOrganizations: function(event) { if (this.locked()) return; this.setData({ organizationQuery: event.detail.value }); this.renderOrganizations(); },
  toggleOrganization: function(event) { if (this.locked()) return; const id = event.currentTarget.dataset.id; if (!this.data.organizations.some(org => org.id === id)) return;
    if (this._targets[id]) delete this._targets[id]; else this._targets[id] = true; this._shareRequest = null; this.renderOrganizations(); },
  selectOrganizations: function(event) { if (this.locked()) return; const clear = event.currentTarget.dataset.clear;
    this.data.visibleOrganizations.forEach(org => { if (clear) delete this._targets[org.id]; else this._targets[org.id] = true; }); this._shareRequest = null; this.renderOrganizations(); },
  cancelShare: function() { if (this.locked()) return; this._targets = {}; this._shareRequest = null; this.setData({ sharing: false, shareItems: [], targetCount: 0 }); },
  share: function() {
    const organizations = this.data.organizations.filter(org => this._targets[org.id]); if (!organizations.length) { this.setData({ notice: batchText.chooseOrganizations }); return; }
    if (organizations.length > this.data.maxTargets) { this.setData({ notice: batchText.organizationLimit(this.data.maxTargets) }); return; }
    if (!this._shareRequest) this._shareRequest = requestId();
    this.prepare('share', 'shareOrganizationConfigurationBatch', { requestId: this._shareRequest,
      items: this.data.shareItems.map(item => ({ kind: item.kind, sourceRecordId: item.sourceRecordId || item.id, sourceRevision: item.sourceRevision })), targetOrganizationIds: organizations.map(org => org.id) },
    [batchText.shareConfirm(this.data.shareItems.length, organizations.length), this.data.shareItems.map(item => item.name).join(text.listSeparator), organizations.map(org => org.name).join(text.listSeparator)].join('\n'));
  },
  toggleBatch: function(event) { if (this.locked()) return; const data = event.currentTarget.dataset;
    const item = this._allItems.find(value => value.id === data.id && !!value.legacy === !!data.legacy); if (item) { item.expanded = !item.expanded; this.renderList(); } },
  batchAt: function(event) { return this.data.items[Number(event.currentTarget.dataset.index)]; },
  receive: function(event) {
    if (this.locked() || !this.data.ready) return; const item = this.batchAt(event); if (!item) return;
    const key = item.id + ':' + item.version + ':' + !!item.legacy; if (!this._requestIds[key]) this._requestIds[key] = requestId();
    this._pending = { action: 'receive', name: 'receiveOrganizationConfigurationBatch', snapshot: orgSession.getSnapshot(), data: { id: item.id, version: item.version, legacy: !!item.legacy, requestId: this._requestIds[key] } }; this.confirm();
  },
  revoke: function(event) { const item = this.batchAt(event); if (item && item.enabled) this.prepare('revoke', 'revokeOrganizationConfigurationBatch', { id: item.id, version: item.version, legacy: !!item.legacy }, batchText.revokeConfirm((item.targetOrganizations || []).length)); },
  openDraft: async function(value, preserve) {
    if (this.data.confirmation) return; const selected = typeof value === 'string' ? { id: value } : value.currentTarget ? this.batchAt(value) : value; if (!selected) return;
    const request = orgSession.beginRequest(this, 'configurationCopy'); this.setData({ loading: true, detailReady: false, notice: '', picker: null, previewReady: false, identityPreviews: [] }); this._previewToken = null;
    try {
      const batch = await this.call('getOrganizationConfigurationBatch', { id: selected.id, legacy: !!selected.legacy, tab: 'drafts' }); if (!this.current(request)) return;
      const previous = preserve ? this._editors : [], editors = [];
      this._batch = batch; this.setData({ batchDraft: displayBatch(batch), detailItems: [] });
      for (const item of batch.items) {
        const editor = { item, mapping: {}, references: [], legacyNatureIds: [], legacyNatureOptions: [], descriptionChoice: '' };
        if (batch.state === 'draft' && batch.shareAvailable) {
          const candidates = await this.call('getOrganizationConfigurationBatchCandidates', { id: batch.id, itemId: item.id, legacy: !!batch.legacy }); if (!this.current(request)) return;
          const refs = item.kind === 'hr.identities' ? (item.payload.natureReferences || []).map(ref => ({ token: 'nature:' + ref.id, kind: 'nature', label: ref.name })) : candidates.references || [];
          editor.references = refs.map(ref => {
            let choices = ref.kind === 'person' ? candidates.people || [] : ref.kind === 'assignments' ? candidates.assignments || [] : (candidates.choices || {})[ref.kind] || [];
            if (ref.kind === 'field') choices = choices.filter(choice => choice.fieldType === ref.fieldType);
            choices = choices.map(choice => Object.assign({}, choice, { name: String(choice.id).startsWith('batch:') ? batchText.batchReference + ' · ' + choice.name : choice.name }));
            return Object.assign({}, ref, { choices, kindLabel: ref.kind === 'nature' ? relations.sourceNature : text.referenceKinds[ref.kind], selectedIndex: -1, selectedLabel: text.chooseTargetOption });
          }); editor.legacyNatureOptions = ((candidates.choices || {}).nature || []).map(choice => Object.assign({}, choice, {
            name: String(choice.id).startsWith('batch:') ? batchText.batchReference + ' · ' + choice.name : choice.name
          }));
          const saved = previous.find(value => value.item.id === item.id && value.item.kind === item.kind);
          if (saved) {
            editor.references.forEach(ref => {
              const choice = ref.choices.find(value => value.id === saved.mapping[ref.token]);
              if (!choice) return;
              editor.mapping[ref.token] = choice.id; ref.selectedIndex = ref.choices.indexOf(choice);
              ref.selectedLabel = [choice.name, choice.assignmentLabel].filter(Boolean).join(' · ');
            });
            editor.legacyNatureIds = saved.legacyNatureIds.filter(id => editor.legacyNatureOptions.some(choice => choice.id === id));
            editor.descriptionChoice = saved.descriptionChoice;
          }
        } editors.push(editor);
      }
      this._editors = editors;
      this.setData({ needsActivation: batch.items.some(item => { const notice = displayItem(item).preview.notice; return notice === text.draftNotice || notice === text.schemeNotice || notice === text.sharedNotice; }),
        detailItems: this._editors.map(editor => Object.assign(displayItem(editor.item), { references: editor.references, legacyNatureOptions: editor.legacyNatureOptions,
        legacyNatureSelected: editor.legacyNatureIds.reduce((result, id) => { result[id] = true; return result; }, {}),
        canEdit: !!copiedConfigurationDestination(Object.assign({}, editor.item, { state: batch.state })) })), detailReady: true }); this.updateComplete();
    } catch (error) { if (this.current(request)) this.setData({ notice: getErrorText(error, ui.operationFailed) }); }
    finally { if (this.current(request)) this.setData({ loading: false }); }
  },
  updateComplete: function() { this.setData({ complete: this._editors.every(editor => editor.references.every(ref => !!editor.mapping[ref.token]) && (editor.item.kind !== 'hr.identities' || editor.references.length || editor.legacyNatureIds.length)) }); },
  invalidatePreview: function() { this._previewToken = null; this.setData({ previewReady: false, identityPreviews: [] }); },
  chooseReference: function(event) { if (this.locked()) return; const data = event.currentTarget.dataset, editor = this._editors[Number(data.itemIndex)], ref = editor && editor.references[Number(data.index)];
    const selected = ref && ref.choices[Number(event.detail.value)]; if (selected) this.setReference(Number(data.itemIndex), Number(data.index), selected); },
  setReference: function(itemIndex, index, selected) {
    const editor = this._editors[itemIndex], ref = editor && editor.references[index]; if (!ref) return; editor.mapping[ref.token] = selected ? selected.id : '';
    ref.selectedIndex = selected ? ref.choices.findIndex(choice => choice.id === selected.id) : -1; ref.selectedLabel = selected ? [selected.name, selected.assignmentLabel].filter(Boolean).join(' · ') : text.chooseTargetOption;
    this.invalidatePreview(); this.setData({ ['detailItems[' + itemIndex + '].references[' + index + '].selectedIndex']: ref.selectedIndex, ['detailItems[' + itemIndex + '].references[' + index + '].selectedLabel']: ref.selectedLabel }); this.updateComplete();
  },
  openPicker: function(event) { if (this.locked() || !this.data.detailReady) return; const itemIndex = Number(event.currentTarget.dataset.itemIndex), index = Number(event.currentTarget.dataset.index), editor = this._editors[itemIndex], ref = editor && editor.references[index]; if (!ref) return;
    this.setData({ picker: { itemIndex, index, title: ref.label, level: ref.kind === 'assignments' ? 'assignment' : 'person' }, pickerOptions: ref.choices, pickerValue: ref.choices.filter(choice => choice.id === editor.mapping[ref.token]) }); },
  closePicker: function() { this.setData({ picker: null, pickerOptions: [], pickerValue: [] }); },
  confirmPicker: function(event) { if (!this.data.picker) return; const picker = this.data.picker, key = (event.detail.keys || [])[0];
    this.setReference(picker.itemIndex, picker.index, this._editors[picker.itemIndex].references[picker.index].choices.find(item => item.id === key)); this.closePicker(); },
  toggleLegacyNature: function(event) {
    if (this.locked()) return; const itemIndex = Number(event.currentTarget.dataset.itemIndex), id = event.currentTarget.dataset.id, editor = this._editors[itemIndex];
    if (!editor || !editor.legacyNatureOptions.some(item => item.id === id)) return;
    editor.legacyNatureIds = editor.legacyNatureIds.includes(id) ? editor.legacyNatureIds.filter(value => value !== id) : editor.legacyNatureIds.concat(id); this.invalidatePreview();
    this.setData({ ['detailItems[' + itemIndex + '].legacyNatureSelected']: editor.legacyNatureIds.reduce((result, value) => { result[value] = true; return result; }, {}) }); this.updateComplete();
  },
  chooseIdentityDescription: function(event) {
    if (this.locked()) return; const id = event.currentTarget.dataset.id, choice = event.currentTarget.dataset.choice, editor = this._editors.find(value => value.item.id === id);
    if (!editor || !['existing', 'incoming'].includes(choice)) return; editor.descriptionChoice = choice; this._previewToken = null;
    const index = this.data.identityPreviews.findIndex(value => value.itemId === id); if (index >= 0) this.setData({ ['identityPreviews[' + index + '].descriptionChoice']: choice, previewReady: false });
  },
  applicationItems: function() {
    return this._editors.map(editor => {
      let references = Object.assign({}, editor.mapping);
      if (editor.item.kind === 'hr.identities') { const natureMapping = {}; editor.references.forEach(ref => { natureMapping[ref.token.slice(7)] = editor.mapping[ref.token]; });
        references = { natureIds: editor.references.length ? Array.from(new Set(Object.values(natureMapping))) : editor.legacyNatureIds.slice(), natureMapping, descriptionChoice: editor.descriptionChoice }; }
      return { itemId: editor.item.id, references };
    });
  },
  applyDraft: async function() {
    const batch = this._batch; if (this.locked() || !batch || !batch.shareAvailable || !this.data.detailReady || !this.data.complete) return;
    const data = { id: batch.id, legacy: !!batch.legacy, version: batch.draftVersion || batch.version, items: this.applicationItems() };
    if (!this._previewToken) {
      const request = orgSession.beginRequest(this, 'configurationCopyPreview'); this.setData({ busy: true, notice: '' });
      try {
        const result = await this.call('previewOrganizationConfigurationBatch', data); if (!this.current(request)) return; this._previewToken = result.canApply === true ? result.previewToken || null : null;
        this.setData({ previewReady: !!this._previewToken, identityPreviews: (result.identityPreviews || []).map(value => { const editor = this._editors.find(item => item.item.id === value.itemId);
          return Object.assign({}, value, { name: editor ? displayItem(editor.item).name : '', descriptionChoice: editor ? editor.descriptionChoice : '', natureText: (value.natureNames || []).join(' · ') }); }) });
      } catch (error) { if (this.current(request)) this.setData({ notice: getErrorText(error, ui.operationFailed) }); }
      finally { if (this.current(request)) this.setData({ busy: false }); } return;
    }
    data.previewToken = this._previewToken;
    const lines = this._editors.map(editor => [displayItem(editor.item).name].concat(editor.references.map(ref => text.mapping(ref.label, ref.selectedLabel))).join('\n'));
    this.prepare('apply', 'applyOrganizationConfigurationBatch', data, [batchText.applyConfirm(batch.items.length)].concat(lines).join('\n'));
  },
  enableCopy: function(event) { const editor = this._editors[Number(event.currentTarget.dataset.itemIndex)], activation = editor && editor.item.activation; if (!activation || activation.enabled || !this.data.detailReady) return;
    this.prepare('enable', 'enableOrganizationConfigurationBatchItem', { id: this._batch.id, itemId: editor.item.id, legacy: !!this._batch.legacy, revision: activation.revision }, (activation.shared ? text.enableSharedConfirm : text.enableConfirm)(describeConfiguration('', activation.payload, ui).name, activation.venueName)); },
  editCopy: function(event) { if (this.locked() || !this.data.detailReady) return; const editor = this._editors[Number(event.currentTarget.dataset.itemIndex)]; if (!editor) return;
    const target = copiedConfigurationDestination(Object.assign({}, editor.item, { state: this._batch.state })); if (target) navigateToTrustedRoute(target.path + '?' + Object.keys(target.query).map(key => encodeURIComponent(key) + '=' + encodeURIComponent(target.query[key])).join('&')); },
  back: function() { if (this.locked()) return; this.clear(); this._active = true; this.load(); },
  retry: async function() {
    if (this.locked()) return;
    const recovery = this._writeRecovery;
    if (recovery && ['share', 'receive', 'revoke'].includes(recovery.action)) {
      this.setData({ tab: recovery.action === 'receive' ? 'drafts' : 'outgoing', sharing: false, query: '', status: '', statusIndex: 0 });
      await this.load();
      if (this.data.ready) this._writeRecovery = null;
      return;
    }
    if (this._batch) {
      await this.openDraft(this._batch, true);
      if (this.data.detailReady) this._writeRecovery = null;
      return;
    }
    return this.load();
  },
  prepare: function(action, name, data, body) { if (this.locked()) return; this._pending = { action, name, data, snapshot: orgSession.getSnapshot() };
    this.setData({ confirmation: body, confirmationDanger: action === 'revoke', confirmationText: action === 'revoke' ? text.revoke : action === 'apply' ? text.confirmCopy : action === 'enable' ? text.enable : batchText.confirmShare, notice: '' }); wx.pageScrollTo({ scrollTop: 0, duration: 0 }); },
  cancelConfirmation: function() { if (this.data.busy) return; this._pending = null; this.setData({ confirmation: null }); },
  confirm: async function() {
    if (this.data.busy || !this._pending || !orgSession.isCurrent(this._pending.snapshot)) return; const pending = this._pending, request = orgSession.beginRequest(this, 'configurationCopyWrite'); this.setData({ busy: true, notice: '' });
    try {
      const result = await this.call(pending.name, pending.data); if (!this.current(request)) return; this._pending = null; this._writeRecovery = null; this.setData({ confirmation: null });
      showShortToast(pending.action === 'enable' ? text.enabled : pending.action === 'apply' ? batchText.copied : pending.action === 'receive' ? batchText.received : pending.action === 'share' ? text.shared : text.revoked);
      if (['receive', 'apply', 'enable'].includes(pending.action)) {
        if (pending.action === 'receive') this.setData({ tab: 'drafts' });
        await this.openDraft({ id: result.id || pending.data.id, legacy: !!result.legacy || !!pending.data.legacy });
      }
      else { if (pending.action === 'share') { this._selected = {}; this._shareRequest = null; this.setData({ tab: 'outgoing', sharing: false, shareItems: [] }); } await this.load(); }
    } catch (error) {
      if (this.current(request)) {
        this._writeRecovery = pending; this._pending = null;
        this.setData({ confirmation: null, notice: getErrorText(error, batchText.resultUnknown) });
      }
    }
    finally { if (this.current(request)) this.setData({ busy: false }); }
  }
});
