'use strict';
const copy = require('../../locales/zh-CN/scoringExtension');
const configuration = require('../../../../../locales/zh-CN/authorization').configurationCopy;
const selection = configuration.batch;
const common = require('../../../../../locales/zh-CN/personnelPicker');
const home = require('../../../../../locales/zh-CN/home').text;
const pickerList = require('../../../../../utils/pickerList');
const dialogFocus = require('../../../../../utils/dialogFocus');
const { groupLabels } = require('../../../../../utils/workGroupLabels');

// 旧条件目录使用 deptId。普通评分对象仅在系统来源和所属部门都明确时显示职能组简称。
function displayOptions(options, criterion) {
  const isGroup = row => row.departmentName && (row.sourceType
    ? row.sourceType === 'hr.workGroups' && row.sourceId && row.isAvailable !== false
      && row.departmentId != null && row.departmentId !== ''
    : criterion && row.deptId != null && row.deptId !== '');
  if (!options.some(isGroup)) return options;
  const labels = groupLabels(options.map(row => isGroup(row) ? {
    name: row.originalName || row.name, departmentId: row.sourceType ? row.departmentId : row.deptId, departmentName: row.departmentName
  } : {}), common.groupWithDepartment);
  return options.map((row,index) => isGroup(row) && labels[index] !== row.name
    ? {...row, originalName:row.originalName || row.name, name:labels[index]} : row);
}

function departmentContext(filters) {
  const departments = filters.filter(f => f.key === 'departmentId' || f.key === 'deptId');
  if (departments.length !== 1) return null;
  const {key, ids, labels, index} = departments[0];
  if (labels.indexOf(labels[index]) !== labels.lastIndexOf(labels[index])) return null;
  return ids[index] ? {key, id:ids[index], name:labels[index]} : null;
}

// 只省略筛选条已完整展示的部门，已选摘要、旧项和多归属对象仍显示标签。
function card(row, department) {
  const owner = department && row[department.key];
  const redundant = department && !row.removeOnly && row.isAvailable !== false && !row.groupName
    && !row.description && (!row.sourceType || (row.sourceType === 'hr.workGroups' && row.sourceId))
    && owner != null && typeof owner !== 'object' && String(owner) === department.id
    && row.departmentName === department.name;
  const departmentName = redundant ? '' : row.departmentName;
  const extra = row.extra === row.departmentName ? '' : row.extra;
  const tags = [];
  if (row.removeOnly && !row.keepOnConfirm) tags.push({kind:'warning', text:configuration.draft});
  if (departmentName) tags.push({kind:'department', text:departmentName});
  if (row.groupName) tags.push({kind:'workGroup', text:row.groupName});
  if (extra && !tags.some(tag => tag.text === extra)) tags.push({kind:'role', text:extra});
  // 分栏时名称与标签共用窄列，合计过长的卡片会让末行滚到底仍看不全名称。
  const wide = tags.reduce((length, tag) => length + String(tag.text).length, String(row.name || '').length) > 30;
  return {selectionKey:row.id, _displayName:row.name, description:row.description || '', _wide:wide,
    _roleRows:tags.length ? [{key:row.id,tags}] : []};
}
function countText(criterion, count) {
  return criterion ? common.selectedCount(count) : copy.selectedObjectCount.replace('{count}', count);
}

// 未传 filters 时兼容旧的对象分组。显式传 [] 表示不显示筛选行。
function filterDefinitions({options, criterion, departments, filters}) {
  const tabs = pickerList(departments);
  const explicit = pickerList(filters);
  if (tabs.length) {
    return [{key:'deptId', label:common.department, required:true, showCounts:true,
      options:tabs.map(dept => ({id:dept.deptId, name:dept.deptName}))}].concat(
      explicit.filter(filter => filter && filter.key !== 'deptId'));
  }
  if (filters != null) return explicit;
  if (criterion) return [];
  const names = new Set((options || []).map(row => row.groupName).filter(Boolean));
  return names.size ? [{key:'groupName', label:copy.objectGroup, allLabel:copy.allGroups,
    options:Array.from(names, name => ({id:name,name}))}] : [];
}

function makeFilters(properties, current) {
  const seen = new Set();
  const filters = [];
  for (const filter of filterDefinitions(properties)) {
    if (!filter || !filter.key || seen.has(filter.key)) continue;
    const choices = new Map();
    for (const option of pickerList(filter.options)) {
      if (option && option.id != null && option.name) choices.set(String(option.id), option.name);
    }
    if (!choices.size) continue;
    seen.add(filter.key);
    const ids = Array.from(choices.keys());
    const labels = Array.from(choices.values());
    if (!filter.required) {
      ids.unshift(null);
      labels.unshift(filter.allLabel || common.all);
    }
    // 默认值跟随外层条件，手选“全部”保留 null。必选分页没有默认值时，目录重排也要保留原页。
    const previous = current && current.get(filter.key);
    const initial = filter.defaultId == null ? null : String(filter.defaultId);
    const retained = ids.includes(previous);
    const index = Math.max(0, ids.indexOf(retained ? previous : initial));
    const pinned = retained || (filter.required && initial === null);
    filters.push({key:filter.key, label:filter.label, ids, labels, index, pinned, showCounts:!!filter.showCounts});
  }
  return filters;
}

function matches(row, filter) {
  const id = filter.ids[filter.index];
  if (id === null) return true;
  const value = row[filter.key];
  return value && typeof value === 'object' ? pickerList(value).some(item => item != null && String(item) === id)
    : value != null && String(value) === id;
}

function filterView(filters, options, selected) {
  return filters.map(({key,label,index,ids,labels,showCounts}) => {
    if (!showCounts) return {key,label,index,labels};
    const counts = new Map();
    for (const row of options) {
      if (!selected.has(row.id)) continue;
      const value = row[key];
      for (const item of new Set(value && typeof value === 'object' ? pickerList(value) : [value])) {
        const id = String(item);
        counts.set(id, (counts.get(id) || 0) + 1);
      }
    }
    return {key,label,index,labels:labels.map((text,i) => text + ' · ' +
      common.selectedCount(ids[i] === null ? selected.size : counts.get(ids[i]) || 0))};
  });
}
Component({
  behaviors: [require('../../../../../utils/operationEvents').use('!_pickerInactive bulkState clear noop onKeywordInput onPickerFilter refresh search selectionView updateSelection'), dialogFocus.dialogFocusBehavior],
  options: { styleIsolation: 'apply-shared', multipleSlots: true },
  properties: {
    visible: { type: Boolean, value: false }, title: String,
    options: { type: Array, value: [] }, value: { type: Array, value: [] },
    busy: Boolean, confirmDisabled: Boolean, single: Boolean,
    criterion: Boolean, keywordPlaceholder: String, noMatchText: String, emptyText: String,
    filters: {type: null, value: null},
    filteredBulk: Boolean, allowClearAll: Boolean, departments: {type: Array,value: []}
  },
  data: { copy, localeCopy:common, objectMode:true, selection, query:'', filterRows:[], filterRevision:0,
    criterionSearch:home.search, criterionNoMatch:home.noMatchingResults, selected:[], rows:[], selectedCountText:'',
    selectedExpanded:false, selectedItems:[], hasUnavailable:false, unavailableText:copy.participantScope.unavailable,
    canClear:false, canSelect:false, hasVisibleOptions:false, filteredResults:false, hasCandidates:false },
  observers: {
    'visible,value': function(visible,value) {
      if (!visible) {
        dialogFocus.resetPicker(this);
        return;
      }
      this._activeFilters = new Map();
      this.refresh({filterRevision:this.data.filterRevision + 1,selected:[...new Set((value || []).filter(id => id != null && id !== ''))],query:'',selectedExpanded:false,selectedItems:[]});
    },
    single() { if (this.properties.visible) this.refresh(); },
    'options,departments,criterion,filters': function() {
      if (this.properties.visible) this.refresh({ filterRevision: this.data.filterRevision + 1 });
    }
  },
  pageLifetimes: {
    hide() { this._pickerHidden = true; },
    show() { this._pickerHidden = false; }
  },
  methods: {
    _pickerInactive() {
      return this.properties.busy || this._pickerHidden || this.properties.visible === false;
    },
    noop() {},
    onPickerFilter(e) {
      if (this._pickerInactive()) return;
      const filter = (this._filters || []).find(item => item.key === e.currentTarget.dataset.filter);
      // 同名筛选项的编号可能已变，不能把旧目录的序号套在当前目录上。
      const detail = e.detail;
      if (!detail || (detail.scopeVersion !== undefined && detail.scopeVersion !== this.data.filterRevision)) return;
      const raw = detail.value;
      const index = typeof raw === 'string' && /^(0|[1-9]\d*)$/.test(raw) ? Number(raw) : raw;
      if (!filter || !Number.isInteger(index) || index < 0 || index >= filter.ids.length) return;
      if (index === filter.index) return;
      this._activeFilters.set(filter.key, filter.ids[index]);
      this.refresh({ optionRevision: (this.data.optionRevision || 0) + 1 });
    },
    onPickerAction(e) {
      const action = e.currentTarget.dataset.action;
      if (action === 'all') this.selectAll();
      if (action === 'clear') this.clear();
      if (action === 'clearAll' && this.properties.allowClearAll && !this._pickerInactive()) this.updateSelection(new Set());
    },
    onKeywordInput(e) { this.search(e); },
    confirmSelection() { this.confirm(); },
    cancelSelection() { this.cancel(); },
    toggleOption(e) {
      const {key,current} = e.currentTarget.dataset;
      if (!current) return this.toggle({currentTarget:{dataset:{id:key}}});
      if (this._pickerInactive()) return;
      const ids = new Set(this.data.selected);
      if (ids.delete(key)) this.updateSelection(ids);
    },
    refresh(extra = {}) {
      const selected = new Set(extra.selected || this.data.selected || []);
      const query = (extra.query === undefined ? this.data.query : extra.query).trim().toLowerCase();
      const {criterion} = this.properties;
      const options = displayOptions(this.properties.options, criterion);
      const filters = makeFilters(this.properties, this._activeFilters);
      const department = departmentContext(filters);
      this._filters = filters;
      this._activeFilters = new Map(filters.filter(filter => filter.pinned).map(filter => [filter.key, filter.ids[filter.index]]));
      // 全选作用于可加入的候选。只隐藏了失效旧项时，作用范围没有改变。
      let filteredResults = false;
      const rows = options.filter(row => {
        if (row.removeOnly && !selected.has(row.id)) return false;
        const visible = filters.every(filter => matches(row,filter))
          && (!query || [row.name,row.originalName,row.description,row.groupName,row.departmentName,row.extra].join(' ').toLowerCase().includes(query));
        if (!visible && !row.removeOnly) filteredResults = true;
        return visible;
      }).map(row => ({...card(row,department),id:row.id,removeOnly:row.removeOnly === true,_selected:selected.has(row.id)}));
      const patch = {...extra,filterRows:filterView(filters,options,selected),rows,filteredResults,hasCandidates:options.some(row => !row.removeOnly),
        selectedCountText:countText(criterion,selected.size),...this.bulkState(rows,selected)};
      this._optionById = new Map(options.map(row => [row.id, row]));
      Object.assign(patch, this.selectionView(selected, extra.selectedExpanded, !!extra.selected));
      this.setData(patch);
    },
    selectionView(ids, expanded = this.data.selectedExpanded, reopening = false) {
      const missing = [], attention = [], valid = [];
      const reasons = new Set();
      for (const id of ids) {
        const row = this._optionById.get(id);
        if (!row) {
          missing.push({id, name:copy.visibilityGroups.unavailableOption});
          reasons.add(copy.participantScope.unavailable);
        } else if (row.removeOnly) {
          attention.push(row);
          if (!row.keepOnConfirm) reasons.add(row.unavailableReason || copy.participantScope.unavailable);
        } else {
          valid.push(row);
        }
      }
      const hasUnavailable = reasons.size > 0 || Boolean(this.properties.single && ids.size > 1);
      const unavailableText = hasUnavailable && !reasons.size ? common.singleSelectionLimit
        : reasons.size === 1 ? reasons.values().next().value : copy.participantScope.unavailable;
      const selectedExpanded = ids.size > 0 && (expanded || (hasUnavailable && (reopening || !this.data.hasUnavailable)));
      const selectedItems = selectedExpanded ? missing.concat(attention, valid).map(row => card(row)) : [];
      return {hasUnavailable, unavailableText, selectedExpanded, selectedItems};
    },
    bulkState(rows, ids) {
      return {
        // 移除旧项只切换该行的显示状态，不重排列表或改变相邻项下标。
        hasVisibleOptions:rows.some(row => !row.removeOnly || ids.has(row.id)),
        canClear:this.properties.filteredBulk ? rows.some(row => ids.has(row.id)) : ids.size > 0,
        canSelect:!this.properties.single && rows.some(row => !row.removeOnly && !ids.has(row.id))
      };
    },
    search(e) {
      const query = e.detail.value || '';
      if (this._pickerInactive() || query === this.data.query) return;
      this.refresh({ query, optionRevision: (this.data.optionRevision || 0) + 1 });
    },
    updateSelection(ids) {
      const patch = {selected:[...ids],selectedCountText:countText(this.properties.criterion,ids.size),
        ...this.bulkState(this.data.rows,ids)};
      const {options} = this.properties;
      if (this._filters && this._filters.some(filter => filter.showCounts)) {
        patch.filterRows = filterView(this._filters,options,ids);
      }
      Object.assign(patch, this.selectionView(ids));
      this.data.rows.forEach((row,index) => {
        const selected = ids.has(row.id);
        if (row._selected !== selected) patch[`rows[${index}]._selected`] = selected;
      });
      this.setData(patch);
      this.triggerEvent('selectionchange',{count:ids.size});
    },
    toggleSelectedExpanded() {
      if (this._pickerInactive() || !this.data.selected.length) return;
      const selectedExpanded = !this.data.selectedExpanded;
      const ids = new Set(this.data.selected);
      this.setData(this.selectionView(ids, selectedExpanded));
    },
    toggle(e) {
      if (this._pickerInactive()) return;
      const id = e.currentTarget.dataset.id;
      const row = this.data.rows.find(item => item.id === id);
      if (!row) return;
      const ids = new Set(this.data.selected);
      if (!ids.delete(id)) {
        if (row.removeOnly) return;
        if (this.properties.single) ids.clear();
        ids.add(id);
      }
      this.updateSelection(ids);
    },
    selectAll() {
      if (this._pickerInactive() || this.properties.single) return;
      const ids = new Set(this.data.selected);
      for (const row of this.data.rows) if (!row.removeOnly) ids.add(row.id);
      this.updateSelection(ids);
    },
    clear() {
      if (this._pickerInactive()) return;
      const ids = new Set();
      if (this.properties.filteredBulk) {
        const visible = new Set(this.data.rows.map(row => row.id));
        for (const id of this.data.selected) if (!visible.has(id)) ids.add(id);
      }
      this.updateSelection(ids);
    },
    cancel() { if(!this._pickerInactive())this.triggerEvent('cancel'); },
    confirm() {
      if (this._pickerInactive() || this.properties.confirmDisabled || this.data.hasUnavailable) return;
      if (this.properties.single && this.data.selected.length > 1) return;
      this.triggerEvent('confirm',{ids:this.data.selected.slice()});
    }
  }
});
