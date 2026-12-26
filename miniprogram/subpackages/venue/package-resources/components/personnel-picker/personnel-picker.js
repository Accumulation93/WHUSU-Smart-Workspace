'use strict';

const localeCopy = require('../../../../../locales/zh-CN/personnelPicker');
const relations = require('../../../../../locales/zh-CN/identityNatureRelations');
const model = require('./personnelPickerModel');

function workGroupFilter(options, department, previous) {
  const workGroupOptions = model.workGroupOptions(options, localeCopy.all, department);
  const workGroupIndex = previous ? Math.max(0, workGroupOptions.findIndex((row, i) =>
    i > 0 && row.label === previous.label && row.departmentName === previous.departmentName)) : 0;
  return { workGroupOptions, workGroupIndex, workGroup: workGroupIndex ? workGroupOptions[workGroupIndex] : '' };
}

Component({
  behaviors: [require('../../../../../utils/dialogFocus').dialogFocusBehavior],
  options: {
    multipleSlots: true,
    styleIsolation: 'apply-shared'
  },

  properties: {
    visible: { type: Boolean, value: false, observer: function(value) { this._onVisibleChange(value); } },
    title: { type: String, value: '' },
    options: { type: Array, value: [], observer: function() { this._onOptionsChange(); } },
    value: { type: Array, value: [], observer: function() { this._onValueChange(); } },
    selectionLevel: { type: String, value: 'assignment' },
    multiple: { type: Boolean, value: true },
    loading: { type: Boolean, value: false },
    errorText: { type: String, value: '' },
    contextText: { type: String, value: '' },
    emitSelectionChange: { type: Boolean, value: false },
    confirmDisabled: { type: Boolean, value: false },
    confirmLoading: { type: Boolean, value: false }
  },

  data: {
    localeCopy,
    relations, natureOptions: [], natureIndex: 0, nature: '',
    optionCount: 0,
    filteredOptions: [],
    selectedItems: [],
    selectedExpanded: false,
    draftKeys: [],
    departmentOptions: [],
    identityOptions: [],
    workGroupOptions: [],
    departmentIndex: 0,
    identityIndex: 0,
    workGroupIndex: 0,
    department: '',
    identity: '',
    workGroup: '',
    keyword: '',
    selectedHeading: '',
    candidateHeading: '',
    selectedCountText: ''
  },

  lifetimes: {
    detached: function() { clearTimeout(this._searchTimer); }
  },
  pageLifetimes: {
    hide: function() { clearTimeout(this._searchTimer); }
  },
  methods: {
    _onVisibleChange: function(visible) {
      if (visible) this._resetDraft();
      else clearTimeout(this._searchTimer);
    },

    _onOptionsChange: function() {
      if (this.data.visible) this._refreshOptions(this.data.draftKeys);
    },

    _onValueChange: function() {
      if (this.data.visible) this._resetDraft();
    },

    _resetDraft: function() {
      const keys = model.selectedKeys(this.properties.value, this.properties.selectionLevel);
      clearTimeout(this._searchTimer);
      this._refreshOptions(keys, {
        natureIndex: 0, nature: '',
        departmentIndex: 0,
        identityIndex: 0,
        workGroupIndex: 0,
        department: '',
        identity: '',
        workGroup: '',
        keyword: '',
        selectedExpanded: false,
        draftKeys: keys
      });
    },

    _refreshOptions: function(keys, changes) {
      const normalized = model.normalizeOptions(this.properties.options, this.properties.selectionLevel);
      this._options = normalized;
      this._byKey = new Map();
      this._orderByKey = new Map();
      this._cards = new Map();
      normalized.forEach((item, index) => {
        this._byKey.set(item.selectionKey, item);
        this._orderByKey.set(item.selectionKey, index);
        this._cards.set(item.selectionKey, {
          selectionKey: item.selectionKey,
          _displayName: item.name || localeCopy.unnamed,
          _roleRows: model.roleRows(item, relations.natureMissing, localeCopy.assignmentUnavailable)
        });
      });
      const allLabel = localeCopy.all;
      const departmentOptions = [allLabel].concat(model.optionNames(normalized, 'departmentName'));
      const identityOptions = [allLabel].concat(model.optionNames(normalized, 'identityCategoryName'));
      const state = Object.assign({}, this.data, changes);
      const departmentIndex = state.department ? Math.max(0, departmentOptions.indexOf(state.department, 1)) : 0;
      const department = departmentIndex ? departmentOptions[departmentIndex] : '';
      this._applyView(keys || this.data.draftKeys, Object.assign({
        optionCount: normalized.length,
        natureOptions: [allLabel].concat(model.optionNames(normalized, 'assignmentNatureLabel')),
        departmentOptions,
        identityOptions,
        departmentIndex,
        department,
        selectedHeading: this.properties.selectionLevel === 'person' ? localeCopy.selectedPersonTitle : localeCopy.selectedTitle,
        candidateHeading: this.properties.selectionLevel === 'person' ? localeCopy.candidatePersonTitle : localeCopy.candidateTitle
      }, changes, workGroupFilter(normalized, department, state.workGroup)));
    },

    _applyView: function(keys, changes, selectionOnly) {
      const selectedSet = new Set(keys || []);
      const state = Object.assign({}, this.data, changes || {});
      const patch = Object.assign({}, changes || {});
      const filters = {
        nature: state.nature,
        department: state.department,
        identity: state.identity,
        workGroup: state.workGroup,
        keyword: state.keyword
      };
      if (selectionOnly && this._visibleIndex) {
        const previous = new Set(this.data.draftKeys || []);
        const changedKeys = new Set((this.data.draftKeys || []).concat(keys || []));
        changedKeys.forEach((key) => {
          if (previous.has(key) === selectedSet.has(key)) return;
          const index = this._visibleIndex.get(key);
          if (index !== undefined) patch['filteredOptions[' + index + ']._selected'] = selectedSet.has(key);
        });
      } else {
        patch.filteredOptions = model.filterOptions(this._options || [], filters).map(item =>
          Object.assign({}, this._cards.get(item.selectionKey), { _selected: selectedSet.has(item.selectionKey) }));
        this._visibleIndex = new Map();
        patch.filteredOptions.forEach((item, index) => this._visibleIndex.set(item.selectionKey, index));
      }
      if (selectionOnly || patch.optionCount !== undefined) {
        const selected = (keys || []).filter(key => this._byKey && this._byKey.has(key));
        selected.sort((a, b) => this._orderByKey.get(a) - this._orderByKey.get(b));
        patch.selectedItems = selected.map(key => this._cards.get(key));
        patch.draftKeys = keys || [];
        patch.selectedCountText = (this.properties.selectionLevel === 'person'
          ? localeCopy.selectedPeopleCount : localeCopy.selectedAssignmentCount)(patch.draftKeys.length);
      }
      this.setData(patch);
    },

    toggleOption: function(event) {
      if (this.properties.confirmLoading) return;
      const key = String(event.currentTarget.dataset.key || '');
      if (!key) return;
      const keys = model.toggleSelection(this.data.draftKeys, key, this.properties.multiple);
      this._applyView(keys, null, true);
      if (this.properties.emitSelectionChange) this.triggerEvent('selectionchange', { count: keys.length });
    },

    toggleSelectedExpanded: function() {
      this.setData({ selectedExpanded: !this.data.selectedExpanded });
    },
    onPickerAction: function(event) {
      if (event.currentTarget.dataset.action === 'retry') this.retry();
    },
    onPickerFilter: function(event) {
      switch (event.currentTarget.dataset.filter) {
        case 'nature': return this.onNatureChange(event);
        case 'department': return this.onDepartmentChange(event);
        case 'identity': return this.onIdentityChange(event);
        case 'workGroup': return this.onWorkGroupChange(event);
      }
    },

    onDepartmentChange: function(event) {
      const index = Number(event.detail.value) || 0;
      const department = index ? this.data.departmentOptions[index] : '';
      this._applyView(this.data.draftKeys, Object.assign({ departmentIndex: index, department },
        workGroupFilter(this._options, department, this.data.workGroup)));
    },
    onNatureChange: function(event) {
      const index=Number(event.detail.value)||0, nature=index?this.data.natureOptions[index]:'';
      const tuples=(this._options||[]).reduce((result,item)=>result.concat(Array.isArray(item.assignments)&&item.assignments.length?item.assignments:[item]),[]).filter(item=>!nature||item.assignmentNatureLabel===nature);
      const identities=[localeCopy.all].concat(model.optionNames(tuples,'identityCategoryName'));
      this._applyView(this.data.draftKeys,{natureIndex:index,nature,identityOptions:identities,identityIndex:0,identity:''});
    },

    onIdentityChange: function(event) {
      const index = Number(event.detail.value) || 0;
      this._applyView(this.data.draftKeys, { identityIndex: index, identity: index ? this.data.identityOptions[index] : '' });
    },

    onWorkGroupChange: function(event) {
      const index = Number(event.detail.value) || 0;
      const selected = this.data.workGroupOptions[index];
      this._applyView(this.data.draftKeys, { workGroupIndex: selected ? index : 0, workGroup: index && selected ? selected : '' });
    },

    onKeywordInput: function(event) {
      const keyword = event.detail.value || '';
      clearTimeout(this._searchTimer);
      this._searchTimer = setTimeout(() => {
        this._searchTimer = null;
        if (this.data.visible) this._applyView(this.data.draftKeys, { keyword });
      }, 120);
    },

    confirmSelection: function() {
      if (this.properties.confirmLoading || this.properties.confirmDisabled) return;
      this.triggerEvent('confirm', {
        keys: this.data.draftKeys.slice(),
        items: this.data.selectedItems.map(item => Object.assign({}, this._byKey.get(item.selectionKey)))
      });
    },

    cancelSelection: function() {
      this.triggerEvent('cancel');
    },

    retry: function() {
      this.triggerEvent('retry');
    },

    noop: function() {}
  }
});
