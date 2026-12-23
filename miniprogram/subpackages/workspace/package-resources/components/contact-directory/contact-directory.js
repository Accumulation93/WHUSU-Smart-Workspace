'use strict';
const showActionIssue = require('../../utils/actionFeedback');
const appToast = require('../../../../../utils/appToast');
const copy = require('../../../../../locales/zh-CN/contactDirectory');
const { all: allFilterOptions, confirm: confirmLabel } = require('../../../../../locales/zh-CN/personnelPicker');
const relations = require('../../../../../locales/zh-CN/identityNatureRelations');
const view = require('../../utils/contactDirectoryView');
const { callFunction, getErrorText, showShortToast } = require('../../../../../utils/api');
const session = require('../../../../../utils/orgSession');
const eventBus = require('../../../../../utils/eventBus');
const dateFormatter = require('../../utils/hrProfileDate');
const { getNavigationBarMetrics } = require('../../../../../utils/navigationBarMetrics');
const dimensions = [
  { key: 'departmentIds', same: 'sameDepartment', label: copy.department, options: 'departments' },
  { key: 'identityCategoryIds', same: 'sameIdentity', label: copy.identity, options: 'identities' },
  { key: 'workGroupIds', same: 'sameWorkGroup', label: copy.workGroup, options: 'workGroups' }
];
Component({
  options: { styleIsolation: 'apply-shared' },
  properties: { admin: { type: Boolean, value: false }, initialKey: { type: String, value: '' }, copyId: { type: String, value: '' } },
  data: { copy, allFilterOptions, relations, groups: [], hasContacts: false, rules: [], selected: [], selectedText: '', query: '', tagGroups: [], selectedTags: [], tagsSelected: false, loading: false, busy: false, notice: '', loadFailed: false,
    contact: null, detailKey: '', detailLoading: false, detailNotice: '', hasDetailFields: false, hasRelatedPositions: false, expandedFilters: {}, fieldsExpanded: false, validationAnchor: '',
    draft: null, activeSection: '', activeClause: '', batchMode: false, canCreateRule: false, hasDeletableRules: false,
    fieldsSummary: '', sections: [], fields: [], people: [], pickerVisible: false, pickerValue: [], deleteTargets: null, deleteText: '', typeLabels: [copy.selectPeople, copy.scope, copy.self] },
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
      if (!this.data.admin && this.properties.initialKey) this.openContact({ currentTarget: { dataset: { key: this.properties.initialKey } } });
      else this.load();
    },
    clearPrivate: function() {
      if (this._changed) eventBus.off('org:changed', this._changed);
      this._changed = null;
      this._active = false; session.invalidateRequests(this); this._groups = []; this._metadata = null; this._picker = null;
      this.setData({ activeSection: '', activeClause: '', batchMode: false, canCreateRule: false, hasDeletableRules: false, fieldsSummary: '', groups: [], hasContacts: false, rules: [], selected: [], draft: null, sections: [], fields: [], people: [], pickerVisible: false, pickerValue: [], query: '', tagGroups: [], selectedTags: [], tagsSelected: false, busy: false, deleteTargets: null, contact: null, detailKey: '', detailLoading: false, detailNotice: '', hasDetailFields: false, hasRelatedPositions: false, expandedFilters: {}, fieldsExpanded: false });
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
          this._metadata = result;
          const rules = result.rules.map(rule => Object.assign({}, rule, { canUpdate: rule.canUpdate !== false,
            canDelete: rule.canDelete !== false, summary: view.ruleSections(rule, result, copy, relations) }));
          const hasDeletableRules = rules.some(rule => rule.canDelete);
          this.setData({ rules, canCreateRule: result.canCreate !== false, hasDeletableRules,
            batchMode: hasDeletableRules && this.data.batchMode, people: view.peopleOptions(result.people),
            selected: [], selectedText: copy.selectedRules.replace('{count}', '0'), loadFailed: false });
        } else {
          this._groups = view.decorateGroups(result.groups, dateFormatter, copy);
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
      const selected = (Array.isArray(selectedTags) ? selectedTags : []).filter(key => available.has(key));
      const tagGroups = view.tagGroups(this._groups || [], copy, selected);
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
    toggleTag: function(event) {
      const key = String(event.currentTarget.dataset.key || '');
      if (!key) return;
      const selected = this.data.selectedTags.includes(key)
        ? this.data.selectedTags.filter(item => item !== key)
        : this.data.selectedTags.concat([key]);
      this.setData(this.directoryFilterState(this.data.query, selected));
    },
    clearTagGroup: function(event) {
      const key = event.currentTarget.dataset.key;
      const group = this.data.tagGroups.find(item => item.key === key);
      if (!group || !group.selectedCount) return;
      const groupKeys = new Set(group.options.map(option => option.key));
      const selected = this.data.selectedTags.filter(tag => !groupKeys.has(tag));
      this.setData(this.directoryFilterState(this.data.query, selected));
    },
    clearTags: function() { this.setData(this.directoryFilterState(this.data.query, [])); },
    openContact: async function(event) {
      const key = event.currentTarget.dataset.key || this.data.detailKey;
      const basic = (this._groups || []).flatMap(group => group.items).find(item => item.key === key) || (key === this.properties.initialKey || (this.data.contact && (this.data.contact.related || []).some(item => item.key === key)) ? { key, name: '', related: [] } : null);
      if (!basic) return;
      const request = session.beginRequest(this, 'contactDetail');
      this.setData({ detailKey: key, contact: basic, detailLoading: true, detailNotice: '', hasDetailFields: false, hasRelatedPositions: false }, () => this.scrollTo('#directory-detail'));
      try {
        const result = await callFunction({ name: 'getContactDirectory', data: { key } });
        if (!this.current(request) || this.data.detailKey !== key) return;
        if (result.status !== 'success' || !result.contact) throw result;
        const contact = view.decorateContact(result.contact, dateFormatter, copy);
        this.setData({ contact, detailLoading: false, hasDetailFields: contact.fields.length > 0, hasRelatedPositions: contact.related.length > 0 });
      } catch (error) {
        if (this.current(request) && this.data.detailKey === key) this.setData({ detailLoading: false, detailNotice: getErrorText(error, copy.loadFailed) });
      }
    },
    toggleFilter: function(event) {
      const key = event.currentTarget.dataset.filter;
      this.setData({ ['expandedFilters.' + key]: !this.data.expandedFilters[key] }, () => this.refreshEditor());
    },
    toggleFields: function() { this.setData({ activeSection: this.data.activeSection === 'fields' ? '' : 'fields', fieldsExpanded: this.data.activeSection !== 'fields' }); },
    toggleBatch: function() { if (!this.blocked() && this.data.hasDeletableRules) this.setData({ batchMode: !this.data.batchMode }); },
    toggleRuleDetails: function(event) {
      const index = this.data.rules.findIndex(rule => rule.id === event.currentTarget.dataset.id);
      if (index >= 0) this.setData({ ['rules[' + index + '].expanded']: !this.data.rules[index].expanded });
    },
    editSection: function(event) { if (!this.blocked()) this.setData({ activeSection: event.currentTarget.dataset.section, activeClause: '' }, () => this.refreshEditor()); },
    finishSection: function() { this.setData({ activeSection: '', activeClause: '' }, () => this.refreshEditor()); },
    editClause: function(event) { if (!this.blocked()) this.setData({ activeClause: event.currentTarget.dataset.section + '-' + event.currentTarget.dataset.index }, () => this.refreshEditor()); },
    finishClause: function() { this.setData({ activeClause: '' }, () => this.refreshEditor()); },
    copyValue: function(event) { wx.setClipboardData({ data: event.currentTarget.dataset.value, success: () => showShortToast(copy.copied), fail: () => showShortToast(copy.copyFailed) }); },
    callPhone: function(event) { wx.makePhoneCall({ phoneNumber: event.currentTarget.dataset.phone }); },
    locate: function(event) {
      const key = event.currentTarget.dataset.key;
      if (!(this._groups || []).some(group => group.items.some(item => item.key === key))) return this.openContact(event);
      session.beginRequest(this, 'contactDetail');
      this.setData(Object.assign({ contact: null, detailKey: '', detailLoading: false, detailNotice: '', hasDetailFields: false, hasRelatedPositions: false },
        this.directoryFilterState('', this.data.selectedTags)), () => this.scrollTo('#contact-' + key));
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
      this.setData({ draft, notice: '', validationAnchor: '', activeSection: existing ? '' : 'audience', activeClause: existing ? '' : 'audience-0', expandedFilters: {}, fieldsExpanded: false }, () => { this.refreshEditor(); this.scrollTo('#directory-editor'); });
    },
    refreshEditor: function() {
      const draft = this.data.draft, metadata = this._metadata;
      if (!draft || !metadata) return;
      const peopleIds = new Set((metadata.people || []).map(person => person.personId));
      const departments = new Map(metadata.departments.map(item => [item.id, item.name]));
      const summaries = view.ruleSections(draft, metadata, copy, relations);
      const sections = ['audience', 'targets'].map(key => ({ key, title: copy[key], help: copy[key + 'Help'], typeLabel: copy[key + 'Type'], addLabel: key === 'audience' ? copy.addAudience : copy.addTargets, removeLabel: key === 'audience' ? copy.removeAudience : copy.removeTargets, chooseLabel: key === 'audience' ? copy.chooseAudience : copy.chooseTargets, clauses: draft[key].map((clause, index) => ({
        expanded: this.data.activeClause === key + '-' + index, lines: summaries.find(section => section.key === key).groups[index].lines,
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
          choices: (metadata[dimension.options] || []).filter(option => dimension.key !== 'identityCategoryIds' || !(clause.natureIds || []).length || (option.natureIds || []).some(id => clause.natureIds.includes(id))).map(option => ({ id: option.id,
            name: copy.optionWithDepartment(option.name, departments.get(option.departmentId)),
            selected: (clause[dimension.key] || []).includes(option.id) }))
        }))
      })) }));
      this.setData({ sections, fieldsSummary: summaries[2].groups[0].lines[0], fields: metadata.fields.map(field => Object.assign({}, field, { selected: draft.fieldIds.includes(field.id) })) });
    },
    nameInput: function(event) { this.setData({ 'draft.name': event.detail.value }); },
    enabledChange: function(event) { this.setData({ 'draft.enabled': event.detail.value }); },
    cancel: function() { if (!this.data.busy) this.setData({ draft: null, sections: [], fields: [], notice: '', validationAnchor: '' }); },
    typeChange: function(event) {
      if (this.blocked()) return;
      const { section, index } = event.currentTarget.dataset;
      this.setData({ ['draft.' + section + '[' + index + ']']: view.blankClause(['people', 'scope', 'self'][Number(event.detail.value)]) }, () => this.refreshEditor());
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
      const old = (section ? this.data.draft[section][Number(index)][key] : this.data.draft.fieldIds) || [];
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
    sameChange: function(event) {
      if (this.blocked()) return;
      const { section, index, same, key } = event.currentTarget.dataset;
      this.setData({ ['draft.' + section + '[' + index + '].' + same]: event.detail.value,
        ['draft.' + section + '[' + index + '].' + key]: [] }, () => this.refreshEditor());
    },
    openPeople: function(event) {
      if (this.blocked()) return;
      this._picker = event.currentTarget.dataset;
      const ids = this.data.draft[this._picker.section][Number(this._picker.index)].personIds;
      this.setData({ pickerVisible: true, pickerValue: ids, pickerTitle: this._picker.section === 'audience' ? copy.chooseAudience : copy.chooseTargets }); this.triggerEvent('pickerchange', { visible: true });
    },
    closePeople: function() { this._picker = null; this.setData({ pickerVisible: false, pickerValue: [] }); this.triggerEvent('pickerchange', { visible: false }); },
    confirmPeople: function(event) {
      if (!this._picker) return;
      this.setData({ ['draft.' + this._picker.section + '[' + this._picker.index + '].personIds']: event.detail.keys, activeClause: '' }, () => this.refreshEditor());
      this.closePeople();
    },
    toggleRule: function(event) {
      if (!this.data.batchMode) return;
      if (this.blocked()) return;
      const id = event.currentTarget.dataset.id;
      const selected = this.data.selected.includes(id) ? this.data.selected.filter(value => value !== id) : this.data.selected.concat([id]);
      this.setSelection(selected);
    },
    setSelection: function(selected) {
      const allowed = this.data.rules.filter(rule => rule.canDelete !== false && selected.includes(rule.id)).map(rule => rule.id);
      this.setData({ selected: allowed, selectedText: copy.selectedRules.replace('{count}', String(allowed.length)),
        rules: this.data.rules.map(rule => Object.assign({}, rule, { selected: allowed.includes(rule.id) })) });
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
        const anchor = clause ? 'directory-clause-' + clause : 'directory-rule-name';
        const patch = { notice: issue.message, validationAnchor: anchor };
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
      this.setData({ deleteTargets: targets, deleteText: copy.confirmDelete.replace('{count}', String(targets.length)) }, () => this.scrollTo('#directory-delete'));
    },
    cancelDelete: function() { if (!this.data.busy) this.setData({ deleteTargets: null }); },
    confirmDelete: function() {
      if (this._active === false || this.data.loading || this.data.busy || this.data.loadFailed || !this.data.deleteTargets) return;
      if (!this.data.deleteTargets.every(target => this.data.rules.some(rule => rule.id === target.id && rule.canDelete !== false))) return showActionIssue('changed');
      this.write('batchContactDirectoryRules', { action: 'delete', rules: this.data.deleteTargets.map(rule => ({ id: rule.id, version: rule.version })) });
    },
    write: async function(name, data) {
      const request = session.beginRequest(this, 'write');
      this.setData({ busy: true, notice: '', validationAnchor: '' });
      this.triggerEvent('busychange', { busy: true });
      try {
        const result = await callFunction({ name, data });
        if (!this.current(request)) return;
        if (result.status !== 'success') throw result;
        if (name === 'saveContactDirectoryRule') showShortToast(copy.saved);
        this.setData({ draft: null, sections: [], fields: [], deleteTargets: null });
        await this.load();
      } catch (error) { if (this.current(request)) this.setData({ notice: getErrorText(error, copy.operationFailed) || copy.operationFailed }); }
      finally { if (this.current(request)) { this.setData({ busy: false }); this.triggerEvent('busychange', { busy: false }); } }
    }
  }
});
