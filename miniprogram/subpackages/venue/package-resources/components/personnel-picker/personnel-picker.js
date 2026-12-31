'use strict';

const localeCopy = require('../../../../../locales/zh-CN/personnelPicker');
const relations = require('../../../../../locales/zh-CN/identityNatureRelations');
const selectionCopy = require('../../locales/zh-CN/scoringExtension');
const model = require('./personnelPickerModel');
const dialogFocus = require('../../../../../utils/dialogFocus');
const BATCH = 96;

function identitiesForNature(options, nature) {
  return [localeCopy.all].concat(model.optionNames(options, 'identityCategoryName', nature));
}

// 目录重排或上级筛选变化后，同一下标可能指向另一个部门、职能组或身份。
function filterIndex(event, options, revision) {
  const detail = event && event.detail;
  if (!detail || (detail.scopeVersion !== undefined && detail.scopeVersion !== revision)) return -1;
  const value = detail.value;
  const index = typeof value === 'string' && /^(0|[1-9]\d*)$/.test(value) ? Number(value) : value;
  return Number.isInteger(index) && index >= 0 && index < options.length ? index : -1;
}

function workGroupFilter(options, department, previous) {
  const workGroupOptions = model.workGroupOptions(options, localeCopy.all, department);
  const workGroupIndex = previous ? Math.max(0, workGroupOptions.findIndex((row, i) =>
    i > 0 && row.departmentName === previous.departmentName &&
      (previous.workGroupId ? row.workGroupId === previous.workGroupId
        : !row.workGroupId && (row.originalName || row.label) === (previous.originalName || previous.label)))) : 0;
  return {
    workGroupOptions, workGroupIndex, workGroup: workGroupIndex ? workGroupOptions[workGroupIndex] : '',
    groupDepartmentContext: model.knownGroupDepartment(options, department)
  };
}

Component({
  behaviors: [require('../../../../../utils/operationEvents').use('cancelSelection confirmSelection onNatureChange onPickerAction retry toggleOption toggleSelectedExpanded'), dialogFocus.dialogFocusBehavior],
  options: {
    multipleSlots: true,
    pureDataPattern: /^draftKeys$/,
    styleIsolation: 'apply-shared'
  },

  properties: {
    visible: { type: Boolean, value: false, observer: function(value) { this._onVisibleChange(value); } },
    title: { type: String, value: '' },
    options: { type: Array, value: [], observer: function() { this._onOptionsChange(); } },
    value: { type: Array, value: [], observer: function() { this._onValueChange(); } },
    selectionLevel: { type: String, value: 'assignment' },
    multiple: { type: Boolean, value: true, observer: function() {
      if (this.data.visible && this._byKey) this._applyView(this.data.draftKeys, null, true);
    } },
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
    hasUnavailable: false,
    unavailableText: selectionCopy.participantScope.unavailable,
    selectedExpanded: false,
    selectionCount: 0,
    draftKeys: [],
    filterRevision: 0,
    departmentOptions: [],
    identityOptions: [],
    workGroupOptions: [],
    groupDepartmentContext: '',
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
    detached: function() { this._stopSearch(); }
  },
  pageLifetimes: {
    hide: function() { this._pickerHidden = true; this._stopSearch(true); },
    show: function() { this._pickerHidden = false; this._applyPendingSearch(); }
  },
  methods: {
    _onVisibleChange: function(visible) {
      if (visible) return this._resetDraft();
      this._stopSearch();
      dialogFocus.resetPicker(this);
    },

    _onOptionsChange: function() {
      if (this.data.visible) this._refreshOptions(this.data.draftKeys);
    },

    _onValueChange: function() {
      if (this.data.visible) this._resetDraft();
    },

    _resetDraft: function() {
      const keys = model.selectedKeys(this.properties.value, this.properties.selectionLevel);
      this._stopSearch();
      this._refreshOptions(keys, {
        natureIndex: 0, nature: '',
        departmentIndex: 0,
        identityIndex: 0,
        workGroupIndex: 0,
        department: '',
        identity: '',
        workGroup: '',
        keyword: '',
        selectedExpanded: false
      });
    },

    _refreshOptions: function(keys, changes) {
      const normalized = model.normalizeOptions(this.properties.options, this.properties.selectionLevel);
      const previous = this._options;
      this._options = normalized;
      this._byKey = new Map();
      this._orderByKey = new Map();
      this._cards = new Map();
      normalized.forEach((item, index) => {
        this._byKey.set(item.selectionKey, item);
        this._orderByKey.set(item.selectionKey, index);
      });
      const allLabel = localeCopy.all;
      const departmentOptions = [allLabel].concat(model.optionNames(normalized, 'departmentName'));
      const state = Object.assign({}, this.data, changes);
      const natureOptions = [allLabel].concat(model.optionNames(normalized, 'assignmentNatureLabel'));
      const natureIndex = state.nature ? Math.max(0, natureOptions.indexOf(state.nature, 1)) : 0;
      const nature = natureIndex ? natureOptions[natureIndex] : '';
      const identityOptions = identitiesForNature(normalized, nature);
      const identityIndex = state.identity ? Math.max(0, identityOptions.indexOf(state.identity, 1)) : 0;
      const previousName = state.department || (state.workGroup && state.workGroup.departmentName) || '';
      const currentName = model.restoredDepartment(previous, normalized, previousName);
      const group = currentName === previousName ? state.workGroup
        : currentName && state.workGroup ? Object.assign({}, state.workGroup, {departmentName: currentName}) : '';
      const departmentIndex = state.department ? Math.max(0, departmentOptions.indexOf(currentName, 1)) : 0;
      const department = departmentIndex ? departmentOptions[departmentIndex] : '';
      this._applyView(keys || this.data.draftKeys, Object.assign({
        optionCount: normalized.length,
        filterRevision: this.data.filterRevision + 1,
        natureOptions, natureIndex, nature,
        departmentOptions,
        identityOptions, identityIndex, identity: identityIndex ? identityOptions[identityIndex] : '',
        departmentIndex,
        department,
        selectedHeading: this.properties.selectionLevel === 'person' ? localeCopy.selectedPersonTitle : localeCopy.selectedTitle,
        candidateHeading: this.properties.selectionLevel === 'person' ? localeCopy.candidatePersonTitle : localeCopy.candidateTitle
      }, changes, workGroupFilter(normalized, department, group)));
    },

    _applyView: function(keys, changes, selectionOnly) {
      const selectedSet = new Set(keys || []);
      const state = Object.assign({}, this.data, changes || {});
      const patch = Object.assign({}, changes || {});
      // 切换筛选时只复位候选列表。勾选、移除和展开已选项都保留原阅读位置。
      if (!selectionOnly && changes && changes.optionCount === undefined) {
        patch.optionRevision = (this.data.optionRevision || 0) + 1;
      }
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
          if (index < this.data.filteredOptions.length) patch['filteredOptions[' + index + ']._selected'] = selectedSet.has(key);
        });
      } else {
        // 先确定完整命中集合，清空搜索后立刻点选原末项也能核对。只组装首批卡片。
        this._filtered = model.filterOptions(this._options || [], filters);
        this._visibleIndex = new Map();
        this._filtered.forEach((item, index) => this._visibleIndex.set(item.selectionKey, index));
        patch.filteredOptions = this._nextCandidates(0, selectedSet);
      }
      if (selectionOnly || patch.optionCount !== undefined) {
        const selected = (keys || []).filter(key => this._byKey && this._byKey.has(key));
        selected.sort((a, b) => this._orderByKey.get(a) - this._orderByKey.get(b));
        // 搜索隐藏的卡片仍在全量目录里。只有已离开目录的选择需要用户处理。
        const missing = (keys || []).filter(key => !this._byKey.has(key));
        const overLimit = this.properties.multiple === false && selectedSet.size > 1;
        patch.hasUnavailable = missing.length > 0 || overLimit;
        patch.unavailableText = overLimit && !missing.length
          ? localeCopy.singleSelectionLimit : selectionCopy.participantScope.unavailable;
        this._orderedKeys = missing.concat(selected);
        // 首页评优离页时读取这个纯数据字段。模板只需总数，不逐次发送完整编号。
        this.data.draftKeys = keys;
        patch.selectionCount = keys.length;
        patch.selectedExpanded = !!keys.length && (state.selectedExpanded ||
          (patch.hasUnavailable && !this.properties.loading && !this.properties.errorText));
        if (patch.selectedExpanded) {
          this._showSelected(patch, selectionOnly && this.data.selectedExpanded);
        } else if (this.data.selectedItems.length) patch.selectedItems = [];
        patch.selectedCountText = (this.properties.selectionLevel === 'person'
          ? localeCopy.selectedPeopleCount : localeCopy.selectedAssignmentCount)(keys.length);
      }
      this.setData(patch);
    },

    // 按需生成卡片，避免为尚未翻到的几千人预先拼装全部岗位标签。
    _card: function(selectionKey) {
      if (!this._cards.has(selectionKey)) {
        const item = this._byKey.get(selectionKey);
        this._cards.set(selectionKey, item ? {
          selectionKey, _displayName: item.name || localeCopy.unnamed,
          _roleRows: model.roleRows(item, relations.natureMissing, localeCopy.assignmentUnavailable)
        } : {
          selectionKey, _displayName: selectionCopy.visibilityGroups.unavailableOption, _roleRows: [], _unavailable: true
        });
      }
      return this._cards.get(selectionKey);
    },

    _nextCandidates: function(start, selected) {
      return this._filtered.slice(start, start + BATCH).map(({ selectionKey }) =>
        Object.assign({}, this._card(selectionKey), { _selected: selected.has(selectionKey) }));
    },

    _showSelected: function(patch, keep, more) {
      const shown = this.data.selectedItems;
      if (!keep || (!more && this._orderedKeys.length === 1)) {
        patch.selectedItems = this._orderedKeys.slice(0, BATCH).map(key => this._card(key));
        return;
      }
      // 长名单保留已展开行的位置。移除只隐藏该行，重新选中复用原位置。
      const rest = new Set(this._orderedKeys);
      shown.forEach((row, index) => {
        const key = row.selectionKey;
        const active = rest.delete(key);
        if (active === !!row._removed) patch['selectedItems[' + index + ']'] = active
          ? this._card(key) : { selectionKey: key, _removed: true };
      });
      const count = more ? BATCH : 1;
      Array.from(rest).slice(0, count).forEach((key, i) => {
        patch['selectedItems[' + (shown.length + i) + ']'] = this._card(key);
      });
    },

    _pickerInactive: function() {
      return this._pickerHidden || this.data.visible === false;
    },

    toggleOption: function(event) {
      if (this._pickerInactive() || this.properties.confirmLoading || this.properties.loading || this.properties.errorText) return;
      const key = String(event.currentTarget.dataset.key || '');
      if (!key) return;
      // 已选区可以移除被筛掉或已失效的项。候选区只接受当前仍可见的行。
      if (event.currentTarget.dataset.current) {
        if (!this.data.draftKeys.includes(key)) return;
      } else {
        // 快速点选可能早于 120 ms 搜索更新，先按最新输入核对候选。
        this._applyPendingSearch();
        if (!this._visibleIndex || !this._visibleIndex.has(key)) return;
      }
      const keys = model.toggleSelection(this.data.draftKeys, key, this.properties.multiple);
      this._applyView(keys, null, true);
      if (this.properties.emitSelectionChange) this.triggerEvent('selectionchange', { count: keys.length });
    },

    toggleSelectedExpanded: function() {
      if (this._pickerInactive()) return;
      const patch = { selectedExpanded: !this.data.selectedExpanded, selectedItems: [] };
      if (patch.selectedExpanded) this._showSelected(patch);
      this.setData(patch);
    },
    onPickerAction: function(event) {
      if (this._pickerInactive()) return;
      const action = event.currentTarget.dataset.action;
      if (action === 'retry') return this.retry();
      const patch = {};
      if (action === 'moreSelected' && this.data.selectedExpanded) this._showSelected(patch, true, true);
      if (action === 'moreOptions' && this._filtered) {
        const start = this.data.filteredOptions.length;
        this._nextCandidates(start, new Set(this.data.draftKeys)).forEach((row, i) => {
          patch['filteredOptions[' + (start + i) + ']'] = row;
        });
      }
      if (Object.keys(patch).length) this.setData(patch);
    },
    onPickerFilter: function(event) {
      if (this._pickerInactive()) return;
      switch (event.currentTarget.dataset.filter) {
        case 'nature': return this.onNatureChange(event);
        case 'department': return this.onDepartmentChange(event);
        case 'identity': return this.onIdentityChange(event);
        case 'workGroup': return this.onWorkGroupChange(event);
      }
    },

    onDepartmentChange: function(event) {
      const index = filterIndex(event, this.data.departmentOptions, this.data.filterRevision);
      if (index < 0 || index === this.data.departmentIndex) return;
      const department = index ? this.data.departmentOptions[index] : '';
      this._applyView(this.data.draftKeys, Object.assign({
        filterRevision: this.data.filterRevision + 1, departmentIndex: index, department },
        workGroupFilter(this._options, department, this.data.workGroup)));
    },
    onNatureChange: function(event) {
      const index = filterIndex(event, this.data.natureOptions, this.data.filterRevision);
      if (index < 0 || index === this.data.natureIndex) return;
      const nature = index ? this.data.natureOptions[index] : '';
      const identityOptions = identitiesForNature(this._options, nature);
      const identityIndex = Math.max(0, identityOptions.indexOf(this.data.identity, 1));
      this._applyView(this.data.draftKeys, {
        filterRevision: this.data.filterRevision + 1,
        natureIndex: index, nature, identityOptions, identityIndex, identity: identityIndex ? identityOptions[identityIndex] : ''
      });
    },

    onIdentityChange: function(event) {
      const index = filterIndex(event, this.data.identityOptions, this.data.filterRevision);
      if (index < 0 || index === this.data.identityIndex) return;
      this._applyView(this.data.draftKeys, { identityIndex: index, identity: index ? this.data.identityOptions[index] : '' });
    },

    onWorkGroupChange: function(event) {
      const index = filterIndex(event, this.data.workGroupOptions, this.data.filterRevision);
      if (index < 0 || index === this.data.workGroupIndex) return;
      this._applyView(this.data.draftKeys, { workGroupIndex: index, workGroup: index ? this.data.workGroupOptions[index] : '' });
    },

    _stopSearch: function(keepKeyword) {
      clearTimeout(this._searchTimer);
      this._searchTimer = null;
      if (!keepKeyword) this._pendingKeyword = undefined;
    },
    _applyPendingSearch: function() {
      const keyword = this._pendingKeyword;
      if (keyword === undefined || this._pickerInactive()) return;
      this._stopSearch();
      if (keyword !== this.data.keyword) this._applyView(this.data.draftKeys, { keyword });
    },
    onKeywordInput: function(event) {
      if (this._pickerInactive()) return;
      this._stopSearch();
      this._pendingKeyword = event.detail.value || '';
      this._searchTimer = setTimeout(() => this._applyPendingSearch(), 120);
    },

    confirmSelection: function() {
      if (this._pickerInactive() || this.properties.confirmLoading || this.properties.confirmDisabled || this.properties.loading ||
          this.properties.errorText || this.data.hasUnavailable ||
          (this.properties.multiple === false && this.data.draftKeys.length > 1)) return;
      this.triggerEvent('confirm', {
        keys: this.data.draftKeys.slice(),
        items: this._orderedKeys.map(key => Object.assign({}, this._byKey.get(key)))
      });
    },

    cancelSelection: function() {
      if (this._pickerInactive() || this.properties.confirmLoading) return;
      this.triggerEvent('cancel');
    },

    retry: function() {
      this.triggerEvent('retry');
    },

    noop: function() {}
  }
});
