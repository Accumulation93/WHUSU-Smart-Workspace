'use strict';
const { pageKeyboardBehavior } = require('../../utils/pageKeyboard');
const showActionIssue = require('../../utils/actionFeedback');
const appToast = require('../../utils/appToast');
const workGroupScope = require('../../utils/workGroupScope');
const copy = require('../../locales/zh-CN/contactDirectory');
const feedback = require('../../locales/zh-CN/requestFeedback');
const common = require('../../locales/zh-CN/common');
const picker = require('../../locales/zh-CN/personnelPicker');
const { all: allFilterOptions, confirm: confirmLabel } = picker;
const relations = require('../../locales/zh-CN/identityNatureRelations');
const auth = require('../../locales/zh-CN/authorization');
const scopeLabels = { copy, relations, auth, picker, groupMismatch:require('../../locales/zh-CN/scoringExtension').participantScope.groupMismatch };
const home = require('../../locales/zh-CN/home').text;
const view = require('../../utils/contactDirectoryView');
const { callFunction, getErrorText, showShortToast } = require('../../utils/api');
const session = require('../../utils/orgSession');
const eventBus = require('../../utils/eventBus');
const dateFormatter = require('../../utils/hrProfileDate');
const { getNavigationBarMetrics } = require('../../utils/navigationBarMetrics');
const dimensions = [
  { key: 'departmentIds', same: 'sameDepartment', label: copy.department, options: 'departments' },
  { key: 'identityCategoryIds', same: 'sameIdentity', label: copy.identity, options: 'identities' },
  { key: 'workGroupIds', same: 'sameWorkGroup', label: copy.workGroup, options: 'workGroups' }
];
// 使用与职能组选择器相同的当前归属。只读规则只展示实际部门，不引导修改。
function directoryProjector(metadata) {
  const project = workGroupScope.summaryProjector(metadata, auth.unavailableReference);
  const departments = new Set(metadata.departments.filter(row => row.name).map(row => row.id));
  const groups = new Map(metadata.workGroups.map(row => [row.id, row.departmentId]));
  return (clause, editable) => {
    const result = project(clause);
    if (clause.sameDepartment || !(clause.departmentIds || []).length) return result;
    for (const group of result.selectedGroups) {
      const department = groups.get(group.id);
      if (!departments.has(department) || clause.departmentIds.includes(department)) continue;
      group.highlightDepartment = true;
      if (editable) result.groupWarning = scopeLabels.groupMismatch;
      else {
        group.departmentName = auth.dimensionLabel(auth.fieldLabels.departmentId, group.departmentName);
      }
    }
    return result;
  };
}
function ruleSummary(rule, metadata, project) {
  const projected = { ...rule };
  const groups = {};
  for (const key of ['audience', 'targets']) {
    const clauses = rule[key].map(clause => project(clause, rule.canUpdate !== false));
    projected[key] = clauses.map(item => item.textClause);
    groups[key] = clauses;
  }
  const sections = view.ruleSections(projected, metadata, copy, relations);
  for (const section of sections) {
    if (!groups[section.key]) continue;
    section.groups.forEach((group, index) => {
      const clause = groups[section.key][index];
      group.selectedGroups = clause.selectedGroups;
      group.groupWarning = clause.groupWarning || '';
    });
  }
  return sections;
}

// 多个条件共用选择器，前一次的确认和取消不能改动重开的窗口。
function issueAnchor(issue) {
  return issue.section ? 'directory-clause-' + issue.section + '-' + issue.index : 'directory-rule-name';
}
function validationPatch(draft, anchor) {
  if (!anchor) return {};
  const issue = view.ruleIssue(draft, copy);
  if (issue && issueAnchor(issue) === anchor) return { notice: issue.message };
  return { notice: '', validationAnchor: '' };
}
function stalePicker(data, event) {
  const row = event && event.currentTarget && event.currentTarget.dataset;
  return row && row.pickerRevision != null && Number(row.pickerRevision) !== data.pickerRevision;
}

Component({
  behaviors: [require('../../utils/operationEvents').use('!activate blocked canUpdateRule clearPrivate closeGroups closePeople confirmGroups confirmPeople current directoryFilterState nameInput refreshEditor revealSelectedWorkGroup scrollTo search setDirectoryTags setSelection toggleRelated write'), pageKeyboardBehavior],
  options: { styleIsolation: 'apply-shared' },
  properties: { admin: { type: Boolean, value: false }, initialKey: { type: String, value: '' }, copyId: { type: String, value: '' } },
  data: { copy, allFilterOptions, relations, groups: [], hasContacts: false, rules: [], selected: [], selectedText: '', query: '', tagGroups: [], selectedTags: [], tagsSelected: false, loading: false, busy: false, notice: '', loadFailed: false,
    contact: null, detailKey: '', detailLoading: false, detailNotice: '', hasDetailFields: false, hasRelatedPositions: false, expandedFilters: {}, fieldsExpanded: false, validationAnchor: '',
    pickerRevision:0, groupPicker:null, chooseLabel:picker.choose, groupSearch:home.search, groupNoMatch:home.noMatchingResults,
    draft: null, activeSection: '', activeClause: '', batchMode: false, canCreateRule: false, hasDeletableRules: false,
    fieldsSummary: '', sections: [], fields: [], people: [], pickerVisible: false, pickerValue: [], deleteTargets: null, deleteText: '',
    deleteUnconfirmed: false, closeAction: common.actions.close, refreshAction: feedback.refreshAction, typeLabels: [copy.selectPeople, copy.scope, copy.self] },
  lifetimes: {
    attached: function() { this.activate(); },
    detached: function() { this.clearPrivate(); }
  },
  pageLifetimes: {
    hide: function() { this.clearPrivate(); },
    show: function() { if (!this._active) this.activate(); }
  },
  methods: {
    activate: function() {
      this._active = true;
      this._changed = () => { this.clearPrivate(); this.activate(); };
      eventBus.on('org:changed', this._changed);
      if (!this.data.admin && this.properties.initialKey && this._returnedKey !== this.properties.initialKey) this.openContact({ currentTarget: { dataset: { key: this.properties.initialKey } } });
      else this.load();
    },
    clearPrivate: function() {
      this._directoryPosition = null;
      this._ruleListPosition = null;
      this._groupTarget = null;
      if (this.data.groupPicker) this.setData({ groupPicker:null });
      if (this._changed) eventBus.off('org:changed', this._changed);
      this._changed = null;
      this._active = false; session.invalidateRequests(this); this._groups = []; this._metadata = null; this._picker = null;
      this.setData({ activeSection: '', activeClause: '', batchMode: false, canCreateRule: false, hasDeletableRules: false, fieldsSummary: '', groups: [], hasContacts: false, rules: [], selected: [], draft: null, sections: [], fields: [], people: [], pickerVisible: false, pickerValue: [], query: '', tagGroups: [], selectedTags: [], tagsSelected: false, busy: false, deleteTargets: null, deleteUnconfirmed: false, contact: null, detailKey: '', detailLoading: false, detailNotice: '', hasDetailFields: false, hasRelatedPositions: false, expandedFilters: {}, fieldsExpanded: false });
      this.triggerEvent('pickerchange', { visible: false });
      this.triggerEvent('busychange', { busy: false });
    },
    current: function(request) { return this._active && session.isRequestCurrent(this, request); },
    load: async function() {
      const request = session.beginRequest(this, 'directory');
      const hasExistingGroups = Boolean(this._groups && this._groups.length);
      this.setData({ loading: true, notice: '', groups: hasExistingGroups ? this.data.groups : [] });
      try {
        const result = await callFunction({ name: this.data.admin ? 'getContactDirectoryConfiguration' : 'getContactDirectory', data: this.data.admin ? {} : { summaryOnly: true } });
        if (!this.current(request)) return;
        if (result.status !== 'success') throw result;
        if (this.data.admin) {
          const metadata = { ...result, ...workGroupScope.scopeDirectory(result),
            people: view.directoryPeople(result, picker.groupWithDepartment) };
          this._metadata = metadata;
          const project = directoryProjector(metadata);
          const rules = result.rules.map(rule => Object.assign({}, rule, { canUpdate: rule.canUpdate !== false,
            canDelete: rule.canDelete !== false, summary: ruleSummary(rule, metadata, project) }));
          const hasDeletableRules = rules.some(rule => rule.canDelete);
          this.setData({ rules, canCreateRule: result.canCreate !== false, hasDeletableRules,
            batchMode: hasDeletableRules && this.data.batchMode, people: view.peopleOptions(metadata.people),
            selected: [], selectedText: copy.selectedRules.replace('{count}', '0'), loadFailed: false,
            deleteTargets: null, deleteUnconfirmed: false });
        } else {
          this._groups = view.decorateGroups(result.groups, dateFormatter, copy, picker.groupWithDepartment);
          const filterState = this.directoryFilterState(this.data.query, this.data.selectedTags);
          this.setData(Object.assign({ loadFailed: false }, filterState));
        }
      } catch (error) { if (this.current(request)) this.setData({ notice: getErrorText(error, copy.loadFailed), loadFailed: true }); }
      finally { if (this.current(request)) {
        this.setData({ loading: false });
        const id = this.properties.copyId;
        if (this.data.admin && id && this._openedCopy !== id && !this.data.loadFailed) {
          this._openedCopy = id;
          if (this.data.rules.some(rule => rule.id === id)) this.edit({ currentTarget: { dataset: { id } } });
        }
      } }
    },
    directoryFilterState: function(query, selectedTags) {
      const available = view.availableTagKeys(this._groups || []);
      let selected = (Array.isArray(selectedTags) ? selectedTags : []).filter(key => available.has(key));
      const departments = new Set(selected.filter(key => key.startsWith('department:')));
      let tagGroups = view.tagGroups(this._groups || [], copy, selected);
      if (departments.size) {
        const allowed = new Set();
        for (const group of this._groups || []) {
          for (const item of group.items || []) {
            const tags = item.tags || [];
            if (!tags.some(tag => departments.has(tag.key))) continue;
            for (const tag of tags) if (tag.category === 'workGroup') allowed.add(tag.key);
          }
        }
        selected = selected.filter(key => !key.startsWith('workGroup:') || allowed.has(key));
        for (const field of tagGroups) {
          if (field.key !== 'workGroup') continue;
          field.options = field.options.filter(option => allowed.has(option.key));
          field.selectedCount = field.options.filter(option => option.selected).length;
        }
        tagGroups = tagGroups.filter(field => field.options.length);
      }
      const groups = view.filterGroups(this._groups || [], query, selected);
      return {
        query,
        selectedTags: selected,
        tagsSelected: selected.length > 0,
        tagGroups,
        groups,
        hasContacts: groups.length > 0
      };
    },
    search: function(event) { this.setData(this.directoryFilterState(event.detail.value, this.data.selectedTags)); },
    setDirectoryTags: function(selected) {
      const previous = this.data.tagGroups.find(row => row.key === 'workGroup');
      const next = this.directoryFilterState(this.data.query, selected);
      const current = next.tagGroups.find(row => row.key === 'workGroup');
      const changed = current && current.selectedCount && previous && (current.options.length !== previous.options.length
        || current.options.some((option, index) => option.key !== previous.options[index].key));
      this.setData(next, () => { if (changed) this.revealSelectedWorkGroup(); });
    },
    revealSelectedWorkGroup: function() {
      const index = this.data.tagGroups.findIndex(row => row.key === 'workGroup');
      if (!this._active || this.data.detailKey || index < 0 || !this.data.tagGroups[index].selectedCount) return;
      const row = this.data.tagGroups[index];
      const query = this.createSelectorQuery();
      query.select('#directory-tags-workGroup').boundingClientRect();
      query.selectAll('#directory-tags-workGroup .is-active').boundingClientRect();
      query.exec(result => {
        if (!this._active || this.data.detailKey || row !== this.data.tagGroups[index]) return;
        const strip = result[0], options = result[1];
        if (!strip || !options || !options.length || options.some(box => box.left >= strip.left - 1 && box.right <= strip.right + 1)) return;
        this.setData({ ['tagGroups[' + index + '].scrollTarget']: options[0].id });
      });
    },
    toggleTag: function(event) {
      const key = String(event.currentTarget.dataset.key || '');
      if (!key) return;
      const selected = this.data.selectedTags.includes(key)
        ? this.data.selectedTags.filter(item => item !== key)
        : this.data.selectedTags.concat([key]);
      this.setDirectoryTags(selected);
    },
    clearTagGroup: function(event) {
      const key = event.currentTarget.dataset.key;
      const group = this.data.tagGroups.find(item => item.key === key);
      if (!group || !group.selectedCount) return;
      const groupKeys = new Set(group.options.map(option => option.key));
      const selected = this.data.selectedTags.filter(tag => !groupKeys.has(tag));
      this.setDirectoryTags(selected);
    },
    clearTags: function() { this.setData(this.directoryFilterState(this.data.query, [])); },
    openContact: async function(event) {
      const key = event.currentTarget.dataset.key || this.data.detailKey;
      const retry = this.data.detailNotice && key === this.data.detailKey;
      const basic = (this._groups || []).flatMap(group => group.items).find(item => item.key === key) || (retry || key === this.properties.initialKey || (this.data.contact && (this.data.contact.related || []).some(item => item.key === key)) ? { key, name: '', related: [] } : null);
      if (!basic) return;
      const request = session.beginRequest(this, 'contactDetail');
      if (!this.data.detailKey && this._groups && this._groups.length) {
        const query = this.createSelectorQuery();
        query.selectViewport().scrollOffset();
        const [viewport] = await new Promise(resolve => query.exec(resolve));
        if (!this.current(request)) return;
        this._directoryPosition = { key, scrollTop: viewport && viewport.scrollTop };
      }
      this.setData({ detailKey: key, contact: basic, detailLoading: true, detailNotice: '', hasDetailFields: false, hasRelatedPositions: false }, () => {
        if (this.current(request)) this.scrollTo('#directory-detail');
      });
      try {
        const result = await callFunction({ name: 'getContactDirectory', data: { key } });
        if (!this.current(request) || this.data.detailKey !== key) return;
        if (result.status !== 'success') throw result;
        if (!result.contact) throw { status: 'directory_contactUnavailable', message: copy.contactUnavailable };
        const contact = view.decorateContact(result.contact, dateFormatter, copy, picker.groupWithDepartment, this._groups || []);
        this.setData({ contact, detailLoading: false, hasDetailFields: contact.fields.length > 0, hasRelatedPositions: contact.related.length > 0 });
      } catch (error) {
        if (!this.current(request) || this.data.detailKey !== key) return;
        const stale = error.status === 'directory_contactUnavailable' || error.status === 'forbidden' || error.statusCode === 403;
        if (stale) {
          this._groups = [];
          this._directoryPosition = null;
        }
        this.setData({ detailLoading: false, detailNotice: getErrorText(error, copy.loadFailed),
          ...(stale ? { contact: null, groups: [], tagGroups: [], hasContacts: false } : {}) });
      }
    },
    returnToDirectory: function() {
      if (!this.data.detailKey) return;
      const request = session.beginRequest(this, 'contactDetail');
      const position = this._directoryPosition;
      this._directoryPosition = null;
      this._returnedKey = this.properties.initialKey;
      this.setData({ contact: null, detailKey: '', detailLoading: false, detailNotice: '',
        hasDetailFields: false, hasRelatedPositions: false }, () => {
        if (!this.current(request) || this.data.detailKey) return;
        if (!position) {
          wx.pageScrollTo({ scrollTop: 0, duration: 0 });
          this.load();
          return;
        }
        this.revealSelectedWorkGroup();
        if (Number.isFinite(position.scrollTop)) wx.pageScrollTo({ scrollTop: position.scrollTop, duration: 0 });
        else this.scrollTo('#contact-' + position.key);
      });
    },
    toggleFilter: function(event) {
      const key = event.currentTarget.dataset.filter;
      this.setData({ ['expandedFilters.' + key]: !this.data.expandedFilters[key] }, () => this.refreshEditor());
    },
    toggleFields: function() { this.setData({ activeSection: this.data.activeSection === 'fields' ? '' : 'fields', fieldsExpanded: this.data.activeSection !== 'fields' }); },
    toggleBatch: function() {
      if (this.blocked() || !this.data.hasDeletableRules) return;
      this.setSelection([], !this.data.batchMode);
    },
    toggleRuleDetails: function(event) {
      const index = this.data.rules.findIndex(rule => rule.id === event.currentTarget.dataset.id);
      if (index >= 0) this.setData({ ['rules[' + index + '].expanded']: !this.data.rules[index].expanded });
    },
    editSection: function(event) { if (!this.blocked()) this.setData({ activeSection: event.currentTarget.dataset.section, activeClause: '' }, () => this.refreshEditor()); },
    finishSection: function() { this.setData({ activeSection: '', activeClause: '' }, () => this.refreshEditor()); },
    editClause: function(event) { if (!this.blocked()) this.setData({ activeClause: event.currentTarget.dataset.section + '-' + event.currentTarget.dataset.index }, () => this.refreshEditor()); },
    finishClause: function() { this.setData({ activeClause: '' }, () => this.refreshEditor()); },
    copyValue: function(event) { wx.setClipboardData({ data: event.currentTarget.dataset.value, success: () => showShortToast(copy.copied, 'success'), fail: () => showShortToast(copy.copyFailed) }); },
    callPhone: function(event) { wx.makePhoneCall({ phoneNumber: event.currentTarget.dataset.phone }); },
    locate: function(event) {
      const key = event.currentTarget.dataset.key;
      const target = (this._groups || []).flatMap(group => group.items).find(item => item.key === key);
      if (!target) return this.openContact(event);
      session.beginRequest(this, 'contactDetail');
      this._directoryPosition = null;
      this.setData(Object.assign({ contact: null, detailKey: '', detailLoading: false, detailNotice: '', hasDetailFields: false, hasRelatedPositions: false },
        this.directoryFilterState('', view.tagsForPosition(target, this.data.selectedTags))), () => {
        this.revealSelectedWorkGroup();
        this.scrollTo('#contact-' + key);
      });
    },
    toggleRelated: function(event) {
      const group = Number(event.currentTarget.dataset.group), index = Number(event.currentTarget.dataset.index);
      this.setData({ ['groups[' + group + '].items[' + index + '].expanded']: !this.data.groups[group].items[index].expanded });
    },
    scrollTo: function(selector) {
      const query = this.createSelectorQuery();
      query.select(selector).boundingClientRect(); query.selectViewport().scrollOffset();
      query.exec(result => {
        if (this._active && result[0] && result[1]) wx.pageScrollTo({ scrollTop: Math.max(0, result[0].top + result[1].scrollTop - getNavigationBarMetrics().totalHeight), duration: 200 });
      });
    },
    blocked: function() { return this.data.loading || this.data.busy || this.data.loadFailed || Boolean(this.data.deleteTargets); },
    canUpdateRule: function(id) {
      const rule = this.data.rules.find(item => item.id === id);
      return !!rule && rule.canUpdate !== false;
    },
    edit: function(event) {
      if (this.blocked()) return;
      const id = event.currentTarget.dataset.id;
      const duplicate = Boolean(event.currentTarget.dataset.copy);
      const existing = this.data.rules.find(rule => rule.id === id);
      if ((id && !existing) || !(existing && !duplicate ? this.canUpdateRule(id) : this.data.canCreateRule)) return showActionIssue('changed');
      const draft = view.editableRule(existing);
      if (duplicate) { delete draft.id; delete draft.version; }
      const position = { id };
      this._ruleListPosition = position;
      const query = this.createSelectorQuery();
      query.selectViewport().scrollOffset();
      query.exec(([viewport]) => {
        if (!this._active || this._ruleListPosition !== position || this.blocked()) return;
        position.scrollTop = viewport && viewport.scrollTop;
        this.setData({ draft, notice: '', validationAnchor: '', activeSection: existing ? '' : 'audience', activeClause: existing ? '' : 'audience-0', expandedFilters: {}, fieldsExpanded: false }, () => { this.refreshEditor(); this.scrollTo('#directory-editor'); });
      });
    },
    refreshEditor: function() {
      const draft = this.data.draft, metadata = this._metadata;
      if (!draft || !metadata) return;
      const peopleIds = new Set((metadata.people || []).map(person => person.personId));
      const departments = new Map(metadata.departments.map(item => [item.id, item.name]));
      const summaries = ruleSummary(draft, metadata, directoryProjector(metadata));
      const bySection = new Map(summaries.map(section => [section.key, section.groups]));
      const sections = ['audience', 'targets'].map(key => ({ key, title: copy[key], help: copy[key + 'Help'], typeLabel: copy[key + 'Type'], addLabel: key === 'audience' ? copy.addAudience : copy.addTargets, removeLabel: key === 'audience' ? copy.removeAudience : copy.removeTargets, chooseLabel: key === 'audience' ? copy.chooseAudience : copy.chooseTargets, clauses: draft[key].map((clause, index) => ({
        expanded: this.data.activeClause === key + '-' + index, lines: bySection.get(key)[index].lines,
        selectedGroups: bySection.get(key)[index].selectedGroups,
        groupWarning: bySection.get(key)[index].groupWarning,
        title: copy[key + 'GroupTitle'](index + 1), help: clause.type === 'self' ? copy.selfHelp : copy[key + (clause.type === 'scope' ? 'ScopeHelp' : 'PeopleHelp')],
        sameNature: Boolean(clause.sameNature),
        unrestrictedNature: !(clause.natureIds || []).length && !clause.sameNature,
        natures: (metadata.natures || []).map(item => ({ id:item.id, name:item.name, selected:(clause.natureIds || []).includes(item.id) })),
        index, type: clause.type, typeIndex: ['people', 'scope', 'self'].indexOf(clause.type),
        labels: key === 'targets' ? [copy.targetsPeople, copy.targetsScope, copy.self] : [copy.audiencePeople, copy.audienceScope],
        selectedText: copy.selected.replace('{count}', String((clause.personIds || []).length)),
        selectedPeople: view.selectedPeopleRows(clause.personIds, metadata.people, copy.staleReferences),
        missingPeople: (clause.personIds || []).some(id => !peopleIds.has(id)),
        dimensions: dimensions.map(dimension => Object.assign({}, dimension, {
          filterKey: key + '-' + index + '-' + dimension.key,
          expanded: Boolean(this.data.expandedFilters[key + '-' + index + '-' + dimension.key]),
          summary: clause[dimension.same] ? copy[dimension.same] : ((clause[dimension.key] || []).length ? copy.selectedOptions.replace('{count}', String(clause[dimension.key].length)) : copy.any),
          sameLabel: copy[dimension.same], isSame: Boolean(clause[dimension.same]),
          choices: view.scopeOptions(metadata, clause, dimension, auth.unavailableReference).filter(option => {
            return dimension.key !== 'identityCategoryIds' || !(clause.natureIds || []).length || (option.natureIds || []).some(id => clause.natureIds.includes(id));
          }).map(option => ({ id: option.id,
            name: option.name, departmentName: departments.get(option.departmentId) || option.departmentName || '',
            selected: (clause[dimension.key] || []).includes(option.id) }))
        }))
      })) }));
      this.setData({ ...validationPatch(draft, this.data.validationAnchor), sections, fieldsSummary: summaries[2].groups[0].lines[0], fields: metadata.fields.map(field => Object.assign({}, field, { selected: draft.fieldIds.includes(field.id) })) });
    },
    nameInput: function(event) {
      if (!this.data.draft || this.data.busy) return;
      const name = event.detail.value;
      this.setData({ 'draft.name': name, ...validationPatch({ ...this.data.draft, name }, this.data.validationAnchor) });
    },
    enabledChange: function(event) { this.setData({ 'draft.enabled': event.detail.value }); },
    cancel: function() {
      if (this.data.busy || !this.data.draft) return;
      const position = this._ruleListPosition;
      this.setData({ draft: null, sections: [], fields: [], notice: '', validationAnchor: '' }, () => {
        if (!this._active || !position || this._ruleListPosition !== position) return;
        this._ruleListPosition = null;
        if (Number.isFinite(position.scrollTop)) wx.pageScrollTo({ scrollTop: position.scrollTop, duration: 0 });
        else if (position.id) this.scrollTo('#directory-rule-row-' + position.id);
      });
    },
    typeChange: function(event) {
      if (this.blocked()) return;
      const { section, index } = event.currentTarget.dataset;
      const type = ['people', 'scope', 'self'][Number(event.detail.value)];
      const clause = this.data.draft && this.data.draft[section][Number(index)];
      if (!clause || !type || type === clause.type) return;
      this.setData({ ['draft.' + section + '[' + index + ']']: view.blankClause(type) }, () => this.refreshEditor());
    },
    addClause: function(event) {
      if (this.blocked()) return;
      const key = event.currentTarget.dataset.section;
      const type = event.currentTarget.dataset.type || 'scope', index = this.data.draft[key].length;
      this.setData({ ['draft.' + key]: this.data.draft[key].concat([view.blankClause(type)]), activeClause: key + '-' + index }, () => { this.refreshEditor(); wx.nextTick(() => this.scrollTo('#directory-clause-' + key + '-' + index)); });
    },
    removeClause: function(event) {
      if (this.blocked()) return;
      const { section, index } = event.currentTarget.dataset;
      if (this.data.draft[section].length < 2) return;
      this.setData({ ['draft.' + section]: this.data.draft[section].filter((item, i) => i !== Number(index)), activeClause: '' }, () => this.refreshEditor());
    },
    toggleChoice: async function(event) {
      if (this.blocked()) return;
      const { section, index, key, id } = event.currentTarget.dataset;
      const path = section ? 'draft.' + section + '[' + index + '].' + key : 'draft.fieldIds';
      const draft = this.data.draft, source = draft && section && draft[section][Number(index)];
      if (!draft || (section && !source)) return;
      if (key === 'departmentIds' || key === 'workGroupIds') {
        const metadata = this._metadata;
        const change = view.scopeChange(metadata, source, key, id, scopeLabels);
        if (!change) return showActionIssue('changed');
        const { departmentIds, workGroupIds } = source;
        if (change.dialog && !(await appToast.showModal({ ...change.dialog, content: change.dialog.body })).confirm) return;
        if (this._metadata !== metadata || this.data.draft !== draft || draft[section][Number(index)] !== source ||
          source.departmentIds !== departmentIds || source.workGroupIds !== workGroupIds || this.blocked()) return;
        const updates = {};
        for (const field of Object.keys(change.patch)) updates['draft.' + section + '[' + index + '].' + field] = change.patch[field];
        return this.setData(updates, () => this.refreshEditor());
      }
      const old = (section ? source[key] : draft.fieldIds) || [];
      const next = old.includes(id) ? old.filter(value => value !== id) : old.concat([id]);
      const patch = { [path]: next };
      if(key === 'natureIds') {
        const draft=this.data.draft,clause=draft[section][Number(index)];
        const invalid=(this._metadata.identities||[]).filter(item=>next.length&&(clause.identityCategoryIds||[]).includes(item.id)&&!(item.natureIds||[]).some(nature=>next.includes(nature)));
        if (invalid.length) {
          try {
            const result = await appToast.showModal({ title: relations.incompatibleSelectionTitle, content: [relations.incompatibleSelectionHelp].concat(invalid.map(item => item.name)).join('\n'), confirmText: confirmLabel, cancelText: copy.cancel });
            if (!result.confirm || this.data.draft !== draft) return;
          } catch (error) {
            if (this.data.draft === draft) showShortToast(getErrorText(error, copy.operationFailed));
            return;
          }
        }
        if (section === 'targets') patch['draft.'+section+'['+index+'].sameNature']=false;
        patch['draft.'+section+'['+index+'].identityCategoryIds']=(clause.identityCategoryIds||[]).filter(value=>!invalid.some(item=>item.id===value));
      }
      this.setData(patch, () => this.refreshEditor());
    },
    clearNature: function(event) {
      if (this.blocked()) return;
      const { section, index } = event.currentTarget.dataset;
      const prefix = 'draft.' + section + '[' + index + '].';
      const patch = { [prefix + 'natureIds']: [] };
      if (section === 'targets') patch[prefix + 'sameNature'] = false;
      this.setData(patch, () => this.refreshEditor());
    },
    sameChange: async function(event) {
      if (this.blocked()) return;
      const { section, index, same, key } = event.currentTarget.dataset;
      const draft = this.data.draft, metadata = this._metadata;
      if (section !== 'targets' || !draft) return;
      const clause = draft.targets[Number(index)];
      const enabled = Boolean(event.detail.value);
      const prefix = 'draft.targets[' + index + '].';
      if (key === 'departmentIds' || key === 'workGroupIds') {
        const change = view.relativeScopeChange(metadata, clause, key, enabled, scopeLabels);
        if (!change) return;
        if (change.dialog) {
          const target = this.data.sections.findIndex(item => item.key === section);
          const dimension = dimensions.findIndex(item => item.key === key);
          if (target >= 0 && this.data.sections[target].clauses[index]) {
            this.setData({ ['sections[' + target + '].clauses[' + index + '].dimensions[' + dimension + '].isSame']: Boolean(clause[same]) });
          }
          const result = await appToast.showModal({ ...change.dialog, content: change.dialog.body });
          if (!result.confirm || this.blocked() || this._active === false || this._metadata !== metadata ||
              this.data.draft !== draft || draft.targets[Number(index)] !== clause || !change.current(clause)) return;
        }
        const updates = {};
        for (const field of Object.keys(change.patch)) updates[prefix + field] = change.patch[field];
        return this.setData(updates, () => this.refreshEditor());
      }
      this.setData({ [prefix + same]: enabled, [prefix + key]: [] }, () => this.refreshEditor());
    },
    openGroups(event) {
      if (this.blocked() || this.data.pickerVisible || this.data.groupPicker || this._active === false) return;
      const { section, index } = event.currentTarget.dataset;
      const draft = this.data.draft, metadata = this._metadata;
      const source = draft && draft[section] && draft[section][index];
      const dialog = metadata && view.groupPicker(metadata, source, scopeLabels);
      if (!dialog) return showActionIssue('changed');
      this._groupTarget = { section, index, draft, source, metadata, snapshot:JSON.stringify(source) };
      this.setData({ groupPicker:dialog, pickerRevision:this.data.pickerRevision + 1 });
      this.triggerEvent('pickerchange', { visible:true });
    },
    closeGroups(event) {
      if (stalePicker(this.data, event)) return;
      this._groupTarget = null;
      this.setData({ groupPicker:null });
      this.triggerEvent('pickerchange', { visible:false });
    },
    async confirmGroups(event) {
      if (stalePicker(this.data, event)) return;
      const target = this._groupTarget;
      if (!target || !this.data.groupPicker) return;
      const { section, index, draft, source, metadata, snapshot } = target;
      this.closeGroups();
      const current = () => !this.blocked() && this._active !== false && this.data.draft === draft &&
        this._metadata === metadata && draft[section][index] === source && JSON.stringify(source) === snapshot;
      if (!current()) return showActionIssue('changed');
      const change = view.groupPickerChange(metadata, source, event.detail.ids, scopeLabels);
      if (!change) return showActionIssue('changed');
      if (!change.patch) return;
      if (change.dialog) {
        this._groupTarget = target;
        const result = await appToast.showModal({ ...change.dialog, content:change.dialog.body });
        if (this._groupTarget !== target) return;
        this._groupTarget = null;
        if (!result.confirm || !current()) return;
      }
      this.setData({ ['draft.' + section + '[' + index + '].workGroupIds']:change.patch.workGroupIds }, () => this.refreshEditor());
    },
    openPeople: function(event) {
      if (this.blocked() || this.data.groupPicker || this.data.pickerVisible || this._active === false) return;
      const { section, index } = event.currentTarget.dataset;
      const draft = this.data.draft, source = draft && draft[section] && draft[section][index];
      if (!source || source.type !== 'people') return showActionIssue('changed');
      this._groupTarget = null;
      this._picker = { section, index, draft, source, metadata:this._metadata, ids:source.personIds };
      const ids = source.personIds;
      this.setData({ pickerVisible: true, pickerRevision:this.data.pickerRevision + 1, pickerValue: ids, pickerTitle: this._picker.section === 'audience' ? copy.chooseAudience : copy.chooseTargets }); this.triggerEvent('pickerchange', { visible: true });
    },
    closePeople: function(event) {
      if (stalePicker(this.data, event)) return;
      this._picker = null;
      this.setData({ pickerVisible: false, pickerValue: [] });
      this.triggerEvent('pickerchange', { visible: false });
    },
    confirmPeople: function(event) {
      if (stalePicker(this.data, event) || !this._picker || !this.data.pickerVisible) return;
      const {section, index, draft, source, metadata, ids} = this._picker;
      if (this.blocked() || this._active === false || this.data.draft !== draft || metadata !== this._metadata ||
          draft[section][index] !== source || source.personIds !== ids || source.type !== 'people') {
        this.closePeople();
        return showActionIssue('changed');
      }
      this.setData({ ['draft.' + section + '[' + index + '].personIds']: event.detail.keys, activeClause: '' }, () => this.refreshEditor());
      this.closePeople();
    },
    toggleRule: function(event) {
      if (!this.data.batchMode) return;
      if (this.blocked()) return;
      const id = event.currentTarget.dataset.id;
      const selected = this.data.selected.includes(id) ? this.data.selected.filter(value => value !== id) : this.data.selected.concat([id]);
      this.setSelection(selected);
    },
    setSelection: function(selected, batchMode = this.data.batchMode) {
      const requested = new Set(selected);
      const allowed = [];
      const patch = { batchMode };
      this.data.rules.forEach((rule, index) => {
        const checked = batchMode && rule.canDelete !== false && requested.has(rule.id);
        if (checked) allowed.push(rule.id);
        if (!!rule.selected !== checked) patch['rules[' + index + '].selected'] = checked;
      });
      this.setData({ ...patch, selected: allowed, selectedText: copy.selectedRules.replace('{count}', String(allowed.length)) });
    },
    selectAll: function() { if (!this.blocked()) this.setSelection(this.data.rules.map(rule => rule.id)); },
    clearSelection: function() { if (!this.blocked()) this.setSelection([]); },
    save: async function() {
      const source = this.data.draft;
      if (!source || this.blocked() || this._confirmingSave || this._active === false) return;
      if (!(source.id ? this.canUpdateRule(source.id) : this.data.canCreateRule)) return showActionIssue('forbidden');
      const issue = view.ruleIssue(source, copy);
      if (issue) {
        const clause = issue.section ? issue.section + '-' + issue.index : '';
        const anchor = issueAnchor(issue);
        const patch = { notice: issue.message, validationAnchor: anchor, validationSection: issue.section || '' };
        if (clause) Object.assign(patch, { activeSection: issue.section, activeClause: clause });
        this.setData(patch, () => {
          this.refreshEditor();
          wx.nextTick(() => this.scrollTo('#' + anchor));
        });
        return;
      }
      const labels = view.legacyNatureSelections(source, this._metadata.natures || [], relations);
      if (labels.length) {
        this._confirmingSave = true;
        try {
          const result = await appToast.showModal({ title: relations.legacyScopeChangeTitle, content: relations.legacyScopeChangeHelp(labels), confirmText: copy.save, cancelText: copy.cancel });
          if (!result.confirm || this.data.draft !== source) return;
        } catch (error) {
          if (this.data.draft === source) this.setData({ notice: getErrorText(error, copy.operationFailed), validationAnchor: '' });
          return;
        } finally { this._confirmingSave = false; }
      }
      if (this.blocked() || this._active === false) return;
      if (!(source.id ? this.canUpdateRule(source.id) : this.data.canCreateRule)) return showActionIssue('forbidden');
      await this.write('saveContactDirectoryRule', view.payload(source));
    },
    toggleEnabled: function(event) {
      if (this.blocked()) return;
      const rule = this.data.rules.find(item => item.id === event.currentTarget.dataset.id);
      if (!rule || rule.canUpdate === false) return showActionIssue('changed');
      this.write('batchContactDirectoryRules', { action: rule.enabled ? 'disable' : 'enable', rules: [{ id: rule.id, version: rule.version }] });
    },
    deleteSelected: function() {
      if (this.blocked() || !this.data.selected.length) return;
      const targets = this.data.rules.filter(rule => rule.canDelete !== false && this.data.selected.includes(rule.id));
      if (!targets.length) return;
      this.setData({ deleteTargets: targets, deleteText: copy.confirmDelete.replace('{count}', String(targets.length)), notice: '' }, () => this.scrollTo('#directory-delete'));
    },
    cancelDelete: function() {
      if (this.data.busy || !this.data.deleteTargets) return;
      const pending = this.data.deleteUnconfirmed;
      this.setData({ deleteTargets: null, notice: pending ? feedback.writeResultUnknown : '' }, () => {
        if (pending) this.scrollTo('#directory-refresh');
      });
    },
    confirmDelete: function() {
      if (this._active === false || this.data.loading || this.data.busy || this.data.loadFailed || this.data.deleteUnconfirmed || !this.data.deleteTargets) return;
      if (!this.data.deleteTargets.every(target => this.data.rules.some(rule => rule.id === target.id && rule.canDelete !== false))) return showActionIssue('changed');
      this.write('batchContactDirectoryRules', { action: 'delete', rules: this.data.deleteTargets.map(rule => ({ id: rule.id, version: rule.version })) });
    },
    write: async function(name, data) {
      const request = session.beginRequest(this, 'write');
      let savedId;
      this.setData({ busy: true, notice: '', validationAnchor: '' });
      this.triggerEvent('busychange', { busy: true });
      try {
        const result = await callFunction({ name, data });
        if (!this.current(request)) return;
        if (!result || result.status !== 'success') throw result;
        this._ruleListPosition = null;
        this.setData({ draft: null, sections: [], fields: [], deleteTargets: null });
        await this.load();
        if (name === 'saveContactDirectoryRule') savedId = (result.rule && result.rule.id) || data.id;
      } catch (error) {
        if (!this.current(request)) return;
        if (name === 'batchContactDirectoryRules' && data.action === 'delete') {
          const reason = error && getErrorText(error);
          // 响应丢失时可能已经删除。关闭确认区也须先重新读取目录，不能重发原请求。
          if (!reason || error.timedOut || error.statusCode >= 500 || error.statusCode === 408 ||
              (!error.status && !error.code && !error.statusCode) ||
              ['error', 'network_failed', 'unrecognized_response', 'request_in_progress'].includes(error.status) ||
              [feedback.writeResultUnknown, feedback.unsupportedResult, feedback.writeStillPending].includes(reason)) {
            this.setData({ deleteUnconfirmed: true, loadFailed: true, deleteText: feedback.unknownTitle, notice: copy.verifyRuleDeletion });
            return;
          }
        }
        this.setData({ notice: getErrorText(error, copy.operationFailed) || copy.operationFailed });
      }
      finally {
        if (this.current(request)) {
          this.setData({ busy: false }, () => {
            if (!this.current(request) || this.data.draft) return;
            if (this.data.loadFailed) this.scrollTo('#directory-refresh');
            else if (savedId) this.scrollTo('#directory-rule-row-' + savedId);
          });
          this.triggerEvent('busychange', { busy: false });
        }
      }
    }
  }
});
