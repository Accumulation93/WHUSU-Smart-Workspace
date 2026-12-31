'use strict';
const { pageKeyboardBehavior } = require('../../../../utils/pageKeyboard');
const ui = require('../../../../locales/zh-CN/authorization');
const { backToPortal } = require('../../../../locales/zh-CN/home').text;
const personnelPicker = require('../../../../locales/zh-CN/personnelPicker');
const { groupLabels } = require('../../../../utils/workGroupLabels');
const { normalizeOptions, roleTags, roleRows } = require('../../package-resources/components/personnel-picker/personnelPickerModel');
const natureText = require('../../../../locales/zh-CN/identityNatureRelations');
const scoringText = require('../../package-resources/locales/zh-CN/generated/subpackages/scoring/pages/admin/modules/templateBehavior');
const scoringExtension = require('../../package-resources/locales/zh-CN/scoringExtension');
const { callFunction, getErrorText, showShortToast, createResultError, createLocalError } = require('../../../../utils/api');
const orgSession = require('../../../../utils/orgSession');
const { readCurrentAuthorizationAccess } = require('../../../../utils/authorizationAccess');
const { configurationCopyBatchOptions } = require('../../../../utils/authorizationEntryView');
const { getNavigationBarMetrics } = require('../../../../utils/navigationBarMetrics');
const { formatDetailTime } = require('../../../../utils/dateTime');
const { describeConfiguration, copiedConfigurationDestination, copyReferenceOptions, copyDepartmentOptions } = require('../../utils/organizationCopyPresentation');
const { navigateToTrustedRoute, reLaunchTrustedRoute } = require('../../../../utils/trustedNavigation');
const { dialogKeyboardBehavior } = require('../../../../utils/dialogKeyboard');
const text = ui.configurationCopy, batchText = text.batch, detailText = { nature: natureText, scoring: scoringText, unknownRatio: scoringExtension.unknownRatio, scoreOptions: scoringExtension.scoreOptions };
function keyOf(item) { return item.kind + ':' + (item.sourceRecordId || item.id); }
function requestId() { return 'mini-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2); }
function matches(values, query) { return values.some(value => String(value || '').toLowerCase().includes(query)); }
function emptyDirectory() {
  return { items: [], groups: [], organizations: [], next: '', query: '', selectedOnly: false, allVisibleSelected: false,
    selectedCount: 0, selectedText: batchText.selectedItems(0), status: '', statusIndex: 0 };
}
function displaySelection(editor, ref, choice) {
  ref.selectedTags = [];
  ref.selectedLabel = choice ? [choice.name, choice.assignmentLabel].filter(Boolean).join(' · ') : text.chooseTargetOption;
  if (ref.kind === 'person') {
    ref.selectedRoles = [];
    if (!choice) return;
    if (!editor.personOptions) {
      const options = normalizeOptions(ref.choices, 'person');
      editor.personOptions = new Map(options.map(item => [item.personId, item]));
    }
    const person = editor.personOptions.get(choice.id);
    if (person) ref.selectedRoles = roleRows(person).filter(row => row.tags.length);
    return;
  }
  if (!choice || ref.kind !== 'assignments') return;
  const label = [choice.identityCategoryName, choice.departmentName, choice.workGroupName].filter(Boolean).join(' · ');
  if (!label || (choice.assignmentLabel && choice.assignmentLabel !== label)) return;
  if (!editor.assignmentOptions) {
    const options = normalizeOptions(ref.choices, 'assignment');
    editor.assignmentOptions = new Map(options.map(item => [item.assignmentId, item]));
  }
  const assignment = editor.assignmentOptions.get(choice.id);
  if (!assignment) return;
  ref.selectedLabel = choice.name;
  ref.selectedTags = roleTags(assignment);
}
function displayItem(item) {
  const preview = describeConfiguration(item.kind, item.activation ? item.activation.payload : item.payload, ui, detailText);
  return Object.assign({}, item, { name: item.name || preview.name, key: keyOf(item), kindName: ui.resources[item.kind],
    venueName: item.venueName || item.payload && item.payload.sourceVenueName || '', preview });
}
function displayBatch(item) {
  return Object.assign({}, item, { stateText: batchText[item.state === 'draft' ? 'available' : item.state] || '', countText: batchText.itemCount((item.items || []).length),
    createdAtText: item.createdAt ? formatDetailTime(item.createdAt) : '', expanded: false, items: (item.items || []).map(value => Object.assign(displayItem(value), { canEdit: !!copiedConfigurationDestination(Object.assign({}, value, { state: item.state })) })),
    targetOrganizations: (item.targetOrganizations || []).map(org => Object.assign({}, org, { stateText: batchText[org.state] || '' })) });
}
Page({
  behaviors: [require('../../../../utils/operationEvents').use('!applicationItems batchAt call cancelOrganizations clear closePicker confirmDictionary confirmOrganizations confirmPicker current editCopy locked mutationLocked noop onHide onResize onShow onUnload openDraft prepare refreshGroupChoices renderList renderTargets resetPrivate search setReference updateComplete'), dialogKeyboardBehavior, pageKeyboardBehavior],
  data: { ui, text, batchText, backToPortal, accessDenied: false, navTopPx: 0, tone: 'blue', tabs: [], tab: 'source', items: [], groups: [], organizations: [],
    dialogLockKeys: ['sharing', 'organizationPicker', 'picker', 'confirmation'], organizationPicker: false, shareScrollTarget: '', organizationPickerValue: [], selectedOrganizations: [], shareUnknown: false,
    query: '', selectedOnly: false, allVisibleSelected: false, next: '', selectedCount: 0, selectedText: '', targetCount: 0, targetText: '', maxItems: 100, maxTargets: 100,
    sharing: false, shareItems: [], shareCountText: '', ready: false, loading: false, busy: false, notice: '', copyErrorItem: null, batchDraft: null, detailItems: [], detailReady: false, complete: false,
    picker: null, pickerOptions: [], pickerValue: [], confirmation: null, confirmationDanger: false, confirmationText: '', status: '', statuses: [], statusIndex: 0 },
  onLoad: function() { this.setData({ navTopPx: getNavigationBarMetrics().totalHeight }); this.resetPrivate(); this.bindDialogKeyboard(); },
  onResize: function() { this.setData({ navTopPx: getNavigationBarMetrics().totalHeight }); },
  goPortal: function() { reLaunchTrustedRoute('/subpackages/main/pages/portal/portal'); },
  onShow: function() {
    this.bindDialogKeyboard();
    const state = orgSession.consume(this);
    if (state.changed) { this.clear(true); this._resumeDraft = null; }
    this._active = true; this.setData({ tone: state.snapshot.role === 'admin' ? 'admin' : 'blue' });
    const resume = this._resumeDraft; this._resumeDraft = null;
    return this.load(false, resume);
  },
  onHide: function() { this._resumeDraft = this._batch ? { id: this._batch.id, legacy: !!this._batch.legacy } : null; this.clear(true); this.unbindDialogKeyboard(); this.releaseDialogScrollLock(); },
  onUnload: function() { this.clear(); this.unbindDialogKeyboard(); this.releaseDialogScrollLock(); },
  resetPrivate: function() { this._allItems = []; this._selected = {}; this._sourceExpanded = {}; this._targets = Object.create(null); this._shareSnapshot = null; this._shareRecovery = null; this._requestIds = {}; this._shareRequestIds = {}; this._shareRequestKey = ''; this._editors = []; this._batch = null; this._pending = null; this._writeRecovery = null; this._shareRequest = null; },
  clear: function(resetTabs) {
    this._active = false; orgSession.invalidateRequests(this); this.resetPrivate();
    this.setData(Object.assign(emptyDirectory(), resetTabs ? {tabs: []} : {}, { targetCount: 0, targetText: batchText.selectedOrganizations(0), sharing: false, shareItems: [], shareCountText: '',
      ready: false, loading: false, busy: false, notice: '', copyErrorItem: null, batchDraft: null, detailItems: [], detailReady: false, complete: false,
      picker: null, pickerOptions: [], pickerValue: [], confirmation: null, organizationPicker: false, shareScrollTarget: '', organizationPickerValue: [], selectedOrganizations: [], shareUnknown: false, dialogKeyboardHeight: 0 }));
  },
  mutationLocked: function() { return this.data.busy || this.data.loading || !!this.data.confirmation; },
  locked: function() { return this.mutationLocked() || this.data.sharing || this.data.organizationPicker; },
  current: function(request) { return this._active && orgSession.isRequestCurrent(this, request); },
  call: async function(name, data) { const result = await callFunction({ name, data }); if (result.status !== 'success') throw createResultError(result, ui.operationFailed); return result; },
  load: async function(more, resume) {
    more = more === true;
    const request = orgSession.beginRequest(this, 'configurationCopy'); this.setData({ loading: true, ready: false, notice: '', copyErrorItem: null, accessDenied: false });
    try {
      const access = await readCurrentAuthorizationAccess(); if (!this.current(request)) return;
      const options = configurationCopyBatchOptions(access, this.data.tab);
      const switched = options.tab !== this.data.tab;
      if (switched) {
        // 权限变化后，原目录的关键词、勾选与分页位置不再适用。
        this._allItems = []; this._selected = {}; this._sourceExpanded = {}; this._shareRecovery = null;
        more = false;
      }
      this.setData(Object.assign(switched ? emptyDirectory() : {}, { tabs: options.tabs, tab: options.tab },
        options.tab ? {} : { accessDenied: true, notice: ui.forbidden }));
      if (!options.tab) return;
      // 回到后台前的接收草稿时，先复核当前权限，仍可接收才读取草稿。
      if (resume && options.tab === 'incoming') return this.openDraft(resume);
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
      if (options.tab === 'source') { const valid = new Set(this._allItems.map(keyOf)); Object.keys(this._selected).forEach(key => { if (!valid.has(key)) delete this._selected[key]; }); Object.keys(this._sourceExpanded).forEach(key => { if (!valid.has(key)) delete this._sourceExpanded[key]; }); }
      this.setData({ organizations: (result.organizations || []).map(org => ({ id: org.id, name: org.name })), next: result.next || '', ready: true,
        maxItems: result.maxItems || this.data.maxItems, maxTargets: result.maxTargets || this.data.maxTargets,
        statuses: [{ id: '', name: batchText.allStatuses }].concat(['available', 'applied', 'revoked'].map(id => ({ id, name: batchText[id] }))) });
      this.renderList();
      if (options.tab === 'source' && this._shareRecovery) {
        this.setData({ sharing: true, shareItems: this._shareRecovery.items, shareCountText: batchText.itemCount(this._shareRecovery.items.length) });
        this._shareRecovery = null; this.renderTargets();
      }
    } catch (error) {
      if (!this.current(request)) return;
      if (error && (error.statusCode === 403 || error.code === 'authorization_forbidden')) {
        this.setData(Object.assign(emptyDirectory(), { tabs: [], accessDenied: true, notice: ui.forbidden }));
      } else this.setData({ notice: getErrorText(error, ui.operationFailed) });
    }
    finally { if (this.current(request)) this.setData({ loading: false }); }
  },
  renderList: function() {
    if (!this.data.ready) return;
    const query = this.data.query.trim().toLowerCase();
    if (this.data.tab === 'source') {
      const groups = [], byKind = {};
      this._allItems.forEach(item => {
        if (!matches([item.name, item.kindName, item.venueName, item.payload && item.payload.sourceVenueName], query) || (this.data.selectedOnly && !this._selected[keyOf(item)])) return;
        if (!byKind[item.kind]) { byKind[item.kind] = { id: item.kind, name: item.kindName, items: [] }; groups.push(byKind[item.kind]); }
        const expanded = !!this._sourceExpanded[keyOf(item)];
        byKind[item.kind].items.push(Object.assign({}, item, { selected: !!this._selected[keyOf(item)], expanded, sourceActionLabel: expanded ? batchText.collapseConfiguration(item.name) : batchText.expandConfiguration(item.name) }));
      });
      groups.forEach(group => { group.allSelected = group.items.every(item => item.selected); group.countText = batchText.itemCount(group.items.length); });
      const count = Object.keys(this._selected).length; this.setData({ groups, allVisibleSelected: groups.length > 0 && groups.every(group => group.allSelected), selectedCount: count, selectedText: batchText.selectedItems(count) });
    } else this.setData({ items: this._allItems.filter(item => {
      const statusMatches = !this.data.status || (this.data.tab === 'outgoing'
        ? this.data.status === 'revoked' ? !item.enabled : (item.targetOrganizations || []).some(org => org.state === this.data.status)
        : (item.state === 'draft' ? 'available' : item.state) === this.data.status);
      return statusMatches && matches([item.sourceOrganizationName].concat((item.targetOrganizations || []).map(org => org.name), item.items.map(value => value.name)), query);
    }).map(item => Object.assign({}, item, { stateText: this.data.tab === 'outgoing' ? item.enabled ? batchText.sharing : batchText.revoked : item.stateText })) });
  },
  search: function(event) { if (this.locked() || !this.data.ready) return; this.setData({ query: event.detail.value }); this.renderList(); },
  changeStatus: function(event) { if (this.locked()) return; const index = Number(event.detail.value), value = this.data.statuses[index]; if (value) { this.setData({ status: value.id, statusIndex: index }); this.renderList(); } },
  toggleSelectedOnly: function() { if (this.locked()) return; this.setData({ selectedOnly: !this.data.selectedOnly }); this.renderList(); },
  toggleItem: function(event) {
    if (this.locked() || !this.data.ready) return; const key = event.currentTarget.dataset.key;
    if (!this._allItems.some(item => keyOf(item) === key)) return;
    if (this._selected[key]) delete this._selected[key]; else this._selected[key] = true; this.renderList();
  },
  toggleSourceConfiguration: function(event) {
    if (this.locked() || !this.data.ready || this.data.tab !== 'source') return;
    const key = event.currentTarget.dataset.key;
    if (!this._allItems.some(item => keyOf(item) === key)) return;
    if (this._sourceExpanded[key]) delete this._sourceExpanded[key]; else this._sourceExpanded[key] = true;
    this.renderList();
  },
  selectVisible: function(event) {
    if (this.locked() || !this.data.ready || this.data.next) return; const kind = event.currentTarget.dataset.kind, clear = event.currentTarget.dataset.clear;
    this.data.groups.filter(group => !kind || group.id === kind).forEach(group => group.items.forEach(item => { if (clear) delete this._selected[keyOf(item)]; else this._selected[keyOf(item)] = true; })); this.renderList();
  },
  clearSelection: function() { if (this.locked()) return; this._selected = {}; this.renderList(); },
  more: function() { if (!this.locked() && this.data.ready && this.data.next) this.load(true); },
  changeTab: function(event) { const tab = event.currentTarget.dataset.tab; if (this.locked() || !this.data.tabs.includes(tab)) return;
    if (tab === this.data.tab && this.data.ready && !this.data.batchDraft) return;
    if (this._shareRecovery) { this.setData({ tab, query: '', status: '', statusIndex: 0 }); return this.load(); }
    this.clear(); this._active = true; this.setData({ tab }); this.load(); },
  startShare: function(event) {
    if (this.locked() || !this.data.ready) return; const key = event && event.currentTarget && event.currentTarget.dataset.key;
    const selected = this._allItems.filter(item => key ? keyOf(item) === key : this._selected[keyOf(item)]);
    if (!selected.length) { this.setData({ notice: batchText.chooseItems }); return; }
    if (selected.length > this.data.maxItems) { this.setData({ notice: batchText.itemLimit(this.data.maxItems) }); return; }
    this._targets = Object.create(null); this._shareRequest = null; this._shareSnapshot = orgSession.getSnapshot();
    this.setData({ sharing: true, shareScrollTarget: '', shareItems: JSON.parse(JSON.stringify(selected)).map(item => Object.assign(item, { expanded: false, actionLabel: batchText.expandConfiguration(item.name) })), shareCountText: batchText.itemCount(selected.length), targetCount: 0, targetText: batchText.selectedOrganizations(0), selectedOrganizations: [], shareUnknown: false, notice: '' });
  },
  toggleShareConfiguration: function(event) {
    if (this.mutationLocked() || !this.data.sharing || this.data.organizationPicker) return;
    const index = Number(event.currentTarget.dataset.index), item = this.data.shareItems[index];
    if (!item) return;
    const expanded = !item.expanded, prefix = 'shareItems[' + index + ']';
    this.setData({ [prefix + '.expanded']: expanded, [prefix + '.actionLabel']: expanded ? batchText.collapseConfiguration(item.name) : batchText.expandConfiguration(item.name) });
  },
  renderTargets: function(update) {
    const selectedOrganizations = this.data.organizations.filter(org => this._targets[org.id]);
    const count = selectedOrganizations.length;
    this.setData(Object.assign({ selectedOrganizations, targetCount: count, targetText: batchText.selectedOrganizations(count) }, update || {}));
  },
  openOrganizations: function() {
    if (this.mutationLocked() || !this.data.sharing || this.data.organizationPicker || this.data.shareUnknown
        || !orgSession.isCurrent(this._shareSnapshot)) return;
    this.setData({ organizationPicker: true, organizationPickerValue: this.data.selectedOrganizations.map(org => org.id), shareScrollTarget: '' });
  },
  cancelOrganizations: function() {
    if (this.mutationLocked() || !this.data.organizationPicker) return;
    this.setData({ organizationPicker: false, organizationPickerValue: [], shareScrollTarget: 'copy-recipient-field' });
  },
  confirmOrganizations: function(event) {
    if (this.mutationLocked() || !this.data.sharing || !this.data.organizationPicker || this.data.shareUnknown
        || !orgSession.isCurrent(this._shareSnapshot)) return;
    const ids = event && event.detail && event.detail.ids;
    const available = new Set(this.data.organizations.map(org => org.id));
    if (!Array.isArray(ids)) return showShortToast(ui.operationFailed);
    if (ids.some(id => !available.has(id))) {
      showShortToast(scoringExtension.participantScope.unavailable);
      return;
    }
    const selected = new Set(ids);
    const next = Object.create(null);
    for (const org of this.data.organizations) if (selected.has(org.id)) next[org.id] = true;
    if (selected.size !== Object.keys(this._targets).length || ids.some(id => !this._targets[id])) this._shareRequest = null;
    this._targets = next;
    this.renderTargets({ organizationPicker: false, organizationPickerValue: [], shareScrollTarget: 'copy-recipient-field', notice: '' });
  },
  cancelShare: function() { if (this.mutationLocked() || this.data.organizationPicker) return; this._targets = Object.create(null); this._shareRequest = null; this._shareSnapshot = null; this._shareRecovery = null; this._writeRecovery = null;
    this.setData({ sharing: false, organizationPicker: false, shareScrollTarget: '', shareItems: [], selectedOrganizations: [], targetCount: 0, notice: '', shareUnknown: false }); },
  share: async function() {
    if (this.mutationLocked() || !this.data.sharing || this.data.organizationPicker || this._writeRecovery || !orgSession.isCurrent(this._shareSnapshot)) return;
    const organizations = this.data.organizations.filter(org => this._targets[org.id]); if (!organizations.length) { this.setData({ notice: batchText.chooseOrganizations }); return; }
    if (organizations.length > this.data.maxTargets) { this.setData({ notice: batchText.organizationLimit(this.data.maxTargets) }); return; }
    const input = { items: this.data.shareItems.map(item => ({ kind: item.kind, sourceRecordId: item.sourceRecordId || item.id, sourceRevision: item.sourceRevision })), targetOrganizationIds: organizations.map(org => org.id) };
    this._shareRequestKey = JSON.stringify(input);
    if (!this._shareRequestIds[this._shareRequestKey]) this._shareRequestIds[this._shareRequestKey] = requestId();
    this._shareRequest = this._shareRequestIds[this._shareRequestKey];
    this._pending = { action: 'share', name: 'shareOrganizationConfigurationBatch', snapshot: this._shareSnapshot,
      data: JSON.parse(JSON.stringify(Object.assign({ requestId: this._shareRequest }, input))) };
    return this.confirm();
  },
  toggleBatch: function(event) { if (this.locked()) return; const data = event.currentTarget.dataset;
    const item = this._allItems.find(value => value.id === data.id && !!value.legacy === !!data.legacy); if (item) { item.expanded = !item.expanded; this.renderList(); } },
  batchAt: function(event) { return this.data.items[Number(event.currentTarget.dataset.index)]; },
  receive: async function(event) {
    if (this.locked() || !this.data.ready || this._writeRecovery) return;
    const item = this.batchAt(event); if (!item) return;
    await this.openDraft(item, true);
    if (this.data.detailReady && this.data.complete && this._batch && this._batch.state !== 'applied') await this.applyDraft();
  },
  revoke: function(event) { const item = this.batchAt(event); if (item && item.enabled) this.prepare('revoke', 'revokeOrganizationConfigurationBatch', { id: item.id, version: item.version, legacy: !!item.legacy }, { items: item.items, organizations: item.targetOrganizations || [] }); },
  openDraft: async function(value, preserve) {
    if (this.data.confirmation) return; const selected = typeof value === 'string' ? { id: value } : value.currentTarget ? this.batchAt(value) : value; if (!selected) return;
    const request = orgSession.beginRequest(this, 'configurationCopy'); this.setData({ loading: true, detailReady: false, complete: false, notice: '', picker: null });
    try {
      const prepared = await this.call('prepareOrganizationConfigurationBatch', { id: selected.id, legacy: !!selected.legacy, tab: 'incoming' }); if (!this.current(request)) return;
      const batch = prepared.batch;
      const previous = preserve ? this._editors : [], editors = [];
      this._batch = batch; this.setData({ batchDraft: displayBatch(batch), detailItems: [] });
      for (const item of batch.items) {
        const editor = { item, mapping: {}, references: [], legacyNatureIds: [], legacyNatureOptions: [], descriptionChoice: '' };
        if (['available', 'draft'].includes(batch.state) && batch.shareAvailable) {
          const preparedEditor = (prepared.editors || []).find(value => value.itemId === item.id);
          if (!preparedEditor) throw createLocalError(ui.operationFailed);
          const candidates = preparedEditor.candidates, resolved = preparedEditor.references || {};
          editor.requiresNatureSelection = candidates.requiresNatureSelection === true;
          editor.groupChoices = (candidates.choices || {}).workGroup || [];
          editor.mapping = item.kind === 'hr.identities' ? Object.keys(resolved.natureMapping || {}).reduce((result, id) => { result['nature:' + id] = resolved.natureMapping[id]; return result; }, {}) : Object.assign({}, resolved);
          editor.legacyNatureIds = (resolved.natureIds || []).slice();
          const refs = item.kind === 'hr.identities' ? (item.payload.natureReferences || []).map(ref => ({ token: 'nature:' + ref.id, kind: 'nature', label: ref.name })) : candidates.references || [];
          editor.references = refs.map(ref => {
            let choices = ref.kind === 'person' ? candidates.people || [] : ref.kind === 'assignments' ? candidates.assignments || [] : (candidates.choices || {})[ref.kind] || [];
            if (ref.kind === 'field') choices = choices.filter(choice => choice.fieldType === ref.fieldType);
            choices = choices.map(choice => Object.assign({}, choice, { name: String(choice.id).startsWith('batch:') ? batchText.batchReference + ' · ' + choice.name : choice.name }));
            const selectedIndex = choices.findIndex(choice => choice.id === editor.mapping[ref.token]);
            return Object.assign({}, ref, { choices, automatic: selectedIndex >= 0, kindLabel: text.referenceKinds[ref.kind], selectedIndex, selectedLabel: selectedIndex < 0 ? text.chooseTargetOption : choices[selectedIndex].name });
          }); editor.legacyNatureOptions = ((candidates.choices || {}).nature || []).map(choice => Object.assign({}, choice, {
            name: String(choice.id).startsWith('batch:') ? batchText.batchReference + ' · ' + choice.name : choice.name
          }));
          const saved = previous.find(value => value.item.id === item.id && value.item.kind === item.kind);
          if (saved) {
            editor.references.forEach(ref => {
              const choice = ref.choices.find(value => value.id === saved.mapping[ref.token]);
              if (!choice) return;
              editor.mapping[ref.token] = choice.id; ref.selectedIndex = ref.choices.indexOf(choice);
              displaySelection(editor, ref, choice);
            });
            editor.legacyNatureIds = saved.legacyNatureIds.filter(id => editor.legacyNatureOptions.some(choice => choice.id === id));
            editor.descriptionChoice = saved.descriptionChoice;
          }
        } editors.push(editor);
      }
      this._editors = editors;
      this.refreshGroupChoices();
      this.setData({
        detailItems: this._editors.map(editor => Object.assign(displayItem(editor.item), { references: editor.references, requiresNatureSelection: !!editor.requiresNatureSelection, hasMissingReferences: editor.references.some(ref => !ref.automatic) || !!editor.requiresNatureSelection, legacyNatureOptions: editor.legacyNatureOptions,
        legacyNatureSelected: editor.legacyNatureIds.reduce((result, id) => { result[id] = true; return result; }, {}),
        canEdit: !!copiedConfigurationDestination(Object.assign({}, editor.item, { state: batch.state })) })), detailReady: true }); this.updateComplete();
    } catch (error) { if (this.current(request)) this.setData({ notice: getErrorText(error, ui.operationFailed) }); }
    finally { if (this.current(request)) this.setData({ loading: false }); }
  },
  refreshGroupChoices: function(patch) {
    const departments = new Map();
    for (const editor of this._editors) {
      if (editor.item.kind !== 'hr.workGroups') continue;
      const ref = editor.references.find(row => row.kind === 'department');
      if (ref) departments.set(editor.item.id, ref.choices.find(choice => choice.id === editor.mapping[ref.token]));
    }
    this._editors.forEach((editor, itemIndex) => editor.references.forEach((ref, index) => {
      if (ref.kind !== 'workGroup') return;
      ref.choices = copyReferenceOptions(editor.item.payload, ref, editor.mapping, editor.groupChoices,
        id => departments.get(id), batchText.batchReference, groupLabels, personnelPicker.groupWithDepartment);
      ref.selectedIndex = ref.choices.findIndex(choice => choice.id === editor.mapping[ref.token]);
      const selected = ref.choices[ref.selectedIndex];
      if (!selected) editor.mapping[ref.token] = '';
      ref.selectedLabel = selected ? selected.name : text.chooseTargetOption;
      ref.selectedDepartment = selected && selected.departmentName || '';
      if (patch) patch['detailItems[' + itemIndex + '].references[' + index + ']'] = ref;
    }));
  },
  openDictionary: function(event) {
    if (this.locked() || !this.data.detailReady || this.data.picker) return;
    const itemIndex = Number(event.currentTarget.dataset.itemIndex), index = Number(event.currentTarget.dataset.index);
    const editor = this._editors[itemIndex], ref = editor && editor.references[index];
    if (!ref || ref.automatic || !['department', 'workGroup'].includes(ref.kind)) return;
    const department = editor.references.find(item => item.kind === 'department');
    const filters = copyDepartmentOptions(ref.choices, editor.item.payload, ref, editor.mapping, department ? department.choices : [], ui.department);
    const selected = editor.mapping[ref.token];
    this.setData({ picker: { itemIndex, index, dictionary: true, title: ref.kindLabel + ' · ' + ref.label, filters },
      pickerOptions: ref.choices, pickerValue: selected ? [selected] : [] });
  },
  confirmDictionary: function(event) {
    const picker = this.data.picker;
    if (!picker || !picker.dictionary || this.locked() || !this.data.detailReady) return;
    const editor = this._editors[picker.itemIndex], ref = editor && editor.references[picker.index];
    const ids = event.detail.ids;
    if (!ref || !Array.isArray(ids) || ids.length > 1) return;
    const selected = ref.choices.find(option => option.id === ids[0]);
    if (ids.length && !selected) return;
    this.setReference(picker.itemIndex, picker.index, selected);
    this.closePicker();
  },
  updateComplete: function() { this.setData({ complete: this._editors.every(editor => editor.references.every(ref => !!editor.mapping[ref.token]) && (!editor.requiresNatureSelection || editor.legacyNatureIds.length)) }); },
  chooseReference: function(event) { if (this.locked()) return; const data = event.currentTarget.dataset, editor = this._editors[Number(data.itemIndex)], ref = editor && editor.references[Number(data.index)];
    const selected = ref && ref.choices[Number(event.detail.value)]; if (selected) this.setReference(Number(data.itemIndex), Number(data.index), selected); },
  setReference: function(itemIndex, index, selected) {
    const editor = this._editors[itemIndex], ref = editor && editor.references[index]; if (!ref) return; editor.mapping[ref.token] = selected ? selected.id : '';
    ref.selectedIndex = selected ? ref.choices.findIndex(choice => choice.id === selected.id) : -1;
    displaySelection(editor, ref, selected);
    const patch = { ['detailItems[' + itemIndex + '].references[' + index + '].selectedIndex']: ref.selectedIndex,
      ['detailItems[' + itemIndex + '].references[' + index + '].selectedLabel']: ref.selectedLabel };
    if (ref.kind === 'person') patch['detailItems[' + itemIndex + '].references[' + index + '].selectedRoles'] = ref.selectedRoles;
    if (ref.kind === 'assignments') patch['detailItems[' + itemIndex + '].references[' + index + '].selectedTags'] = ref.selectedTags;
    if (ref.kind === 'workGroup') {
      ref.selectedDepartment = selected && selected.departmentName || '';
      patch['detailItems[' + itemIndex + '].references[' + index + '].selectedDepartment'] = ref.selectedDepartment;
    }
    if (ref.kind === 'department') this.refreshGroupChoices(patch);
    this.setData(patch);
    this.updateComplete();
  },
  openPicker: function(event) { if (this.locked() || !this.data.detailReady || this.data.picker) return; const itemIndex = Number(event.currentTarget.dataset.itemIndex), index = Number(event.currentTarget.dataset.index), editor = this._editors[itemIndex], ref = editor && editor.references[index];
    if (!ref || ref.automatic || !['person', 'assignments'].includes(ref.kind)) return;
    this.setData({ picker: { itemIndex, index, title: ref.label, level: ref.kind === 'assignments' ? 'assignment' : 'person' }, pickerOptions: ref.choices, pickerValue: ref.choices.filter(choice => choice.id === editor.mapping[ref.token]) }); },
  closePicker: function() { this.setData({ picker: null, pickerOptions: [], pickerValue: [] }); },
  confirmPicker: function(event) {
    const picker = this.data.picker, keys = event.detail && event.detail.keys;
    if (!picker || picker.dictionary || this.locked() || !this.data.detailReady || !Array.isArray(keys) || keys.length > 1) return;
    const editor = this._editors[picker.itemIndex], ref = editor && editor.references[picker.index];
    if (!ref) return;
    const selected = ref.choices.find(item => item.id === keys[0]);
    if (keys.length && !selected) return;
    this.setReference(picker.itemIndex, picker.index, selected);
    this.closePicker();
  },
  toggleLegacyNature: function(event) {
    if (this.locked()) return; const itemIndex = Number(event.currentTarget.dataset.itemIndex), id = event.currentTarget.dataset.id, editor = this._editors[itemIndex];
    if (!editor || !editor.legacyNatureOptions.some(item => item.id === id)) return;
    editor.legacyNatureIds = editor.legacyNatureIds.includes(id) ? editor.legacyNatureIds.filter(value => value !== id) : editor.legacyNatureIds.concat(id);
    this.setData({ ['detailItems[' + itemIndex + '].legacyNatureSelected']: editor.legacyNatureIds.reduce((result, value) => { result[value] = true; return result; }, {}) }); this.updateComplete();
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
    const batch = this._batch;
    if (this.locked() || this._writeRecovery || !batch || !batch.shareAvailable || !this.data.detailReady || !this.data.complete) return;
    const key = batch.id + ':' + batch.version + ':' + !!batch.legacy;
    if (!this._requestIds[key]) this._requestIds[key] = requestId();
    this._pending = { action: 'copy', name: 'copyOrganizationConfigurationBatch', snapshot: orgSession.getSnapshot(),
      data: { id: batch.id, legacy: !!batch.legacy, version: batch.version, requestId: this._requestIds[key], items: this.applicationItems() } };
    return this.confirm();
  },
  editCopy: function(event) {
    if (this.locked()) return;
    const data = event.currentTarget.dataset, batch = this.data.items[Number(data.batchIndex)];
    const itemIndex = event.detail && event.detail.itemIndex !== undefined ? event.detail.itemIndex : data.itemIndex;
    const item = batch && batch.items[Number(itemIndex)]; if (!item) return;
    const target = copiedConfigurationDestination(Object.assign({}, item, { state: batch.state }));
    if (target) navigateToTrustedRoute(target.path + '?' + Object.keys(target.query).map(key => encodeURIComponent(key) + '=' + encodeURIComponent(target.query[key])).join('&'));
  },
  back: function() { if (this.locked()) return; this.clear(); this._active = true; this.load(); },
  retry: async function() {
    if (this.mutationLocked() || this.data.organizationPicker) return;
    const recovery = this._writeRecovery;
    if (recovery && ['share', 'copy', 'revoke'].includes(recovery.action)) {
      if (recovery.action === 'share') this._shareRecovery = { items: this.data.shareItems };
      this.setData({ tab: recovery.action === 'copy' ? 'incoming' : 'outgoing', batchDraft: null, sharing: false, organizationPicker: false, query: '', status: '', statusIndex: 0 });
      await this.load();
      if (this.data.ready) { this._writeRecovery = null; this._batch = null; this.setData({ shareUnknown: false }); }
      return;
    }
    if (this.data.sharing) return;
    if (this._batch) {
      await this.openDraft(this._batch, true);
      if (this.data.detailReady) this._writeRecovery = null;
      return;
    }
    return this.load();
  },
  prepare: function(action, name, data, body) { if (this.locked()) return;
    this._pending = { action, name, data: JSON.parse(JSON.stringify(data)), snapshot: orgSession.getSnapshot() };
    const items = body.items.map(item => ({ key: keyOf(item), name: item.name, kindName: item.kindName }));
    const organizations = body.organizations.map(org => ({ id: org.id, name: org.name, stateText: org.stateText || '' }));
    this.setData({ confirmation: { items, organizations, countText: batchText.itemCount(items.length), organizationCountText: batchText.organizationCount(organizations.length) },
      confirmationDanger: action === 'revoke', confirmationText: action === 'revoke' ? text.revoke : batchText.confirmShare, notice: '' }); },
  noop: function() {},
  cancelConfirmation: function() { if (this.data.busy) return; this._pending = null; this.setData({ confirmation: null }); },
  confirm: async function() {
    if (this.data.busy || !this._pending || !orgSession.isCurrent(this._pending.snapshot)) return; const pending = this._pending, request = orgSession.beginRequest(this, 'configurationCopyWrite'); this.setData({ busy: true, notice: '', copyErrorItem: null });
    try {
      const result = await this.call(pending.name, pending.data); if (!this.current(request)) return; this._pending = null; this._writeRecovery = null; this.setData({ confirmation: null });
      if (pending.action === 'share') showShortToast(text.shared, 'success');
      if (pending.action === 'copy') {
        this._batch = null; this._editors = [];
        this.setData({ tab: 'incoming', batchDraft: null, detailItems: [], detailReady: false, query: '', status: '', statusIndex: 0 });
      } else if (pending.action === 'share') {
        delete this._shareRequestIds[this._shareRequestKey];
        this._allItems = []; this._selected = {}; this._shareRequest = null; this._shareRecovery = null;
        this.setData(Object.assign(emptyDirectory(), { tab: 'outgoing', sharing: false, organizationPicker: false, shareItems: [], shareUnknown: false }));
      }
      await this.load();
    } catch (error) {
      if (this.current(request)) {
        const unknownShare = pending.action === 'share' && !/^config_copy_/.test(error.code || '');
        this._writeRecovery = pending.action === 'share' ? unknownShare ? pending : null : pending.action === 'copy' && /^config_copy_/.test(error.code || '') ? null : pending; this._pending = null;
        const conflict = error.data && error.data.copyItem;
        const item = pending.action === 'copy' && conflict && this._batch && this._batch.items.find(value => value.kind === conflict.kind && displayItem(value).name === conflict.name);
        this.setData({ confirmation: null, shareUnknown: unknownShare, notice: getErrorText(error, batchText.resultUnknown), copyErrorItem: item ? { name: conflict.name, kindName: ui.resources[conflict.kind] } : null });
      }
    }
    finally { if (this.current(request)) this.setData({ busy: false }); }
  }
});
