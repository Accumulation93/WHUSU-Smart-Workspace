'use strict';
const copy = require('../../locales/zh-CN/scoringExtension');
const selection = require('../../../../../locales/zh-CN/authorization').configurationCopy.batch;
const common = require('../../../../../locales/zh-CN/personnelPicker');
function card(row) {
  const tags = [];
  if (row.departmentName) tags.push({kind:'department', text:row.departmentName});
  if (row.groupName) tags.push({kind:'workGroup', text:row.groupName});
  if (row.extra && !tags.some(tag => tag.text === row.extra)) tags.push({kind:'role', text:row.extra});
  return {selectionKey:row.id, _displayName:row.name, description:row.description || '',
    _roleRows:tags.length ? [{key:row.id,tags}] : []};
}
function countText(criterion, count) {
  return criterion ? common.selectedCount(count) : copy.selectedObjectCount.replace('{count}', count);
}

// 未传 filters 时兼容旧的对象分组。显式传 [] 表示不显示筛选行。
function filterDefinitions({options, criterion, departments, filters}) {
  if (departments && departments.length) {
    return [{key:'deptId', label:common.department, required:true, showCounts:true,
      options:departments.map(dept => ({id:dept.deptId, name:dept.deptName}))}].concat(
      (filters || []).filter(filter => filter && filter.key !== 'deptId'));
  }
  if (Array.isArray(filters)) return filters;
  if (criterion) return [];
  const names = new Set((options || []).map(row => row.groupName).filter(Boolean));
  return names.size ? [{key:'groupName', label:copy.objectGroup, allLabel:copy.allGroups,
    options:Array.from(names, name => ({id:name,name}))}] : [];
}

function makeFilters(properties, current) {
  const seen = new Set();
  const filters = [];
  for (const filter of filterDefinitions(properties)) {
    if (!filter || !filter.key || seen.has(filter.key) || !Array.isArray(filter.options)) continue;
    const choices = new Map();
    for (const option of filter.options) {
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
    const index = Math.max(0, ids.indexOf(current && current.get(filter.key)));
    filters.push({key:filter.key, label:filter.label, ids, labels, index, showCounts:!!filter.showCounts});
  }
  return filters;
}

function matches(row, filter) {
  const id = filter.ids[filter.index];
  if (id === null) return true;
  const value = row[filter.key];
  return Array.isArray(value) ? value.some(item => item != null && String(item) === id)
    : value != null && String(value) === id;
}

function filterView(filters, options, selected) {
  return filters.map(({key,label,index,ids,labels,showCounts}) => {
    if (!showCounts) return {key,label,index,labels};
    const counts = new Map();
    for (const row of options) {
      if (!selected.has(row.id)) continue;
      const value = row[key];
      for (const item of new Set(Array.isArray(value) ? value : [value])) {
        const id = String(item);
        counts.set(id, (counts.get(id) || 0) + 1);
      }
    }
    return {key,label,index,labels:labels.map((text,i) => text + ' · ' +
      common.selectedCount(ids[i] === null ? selected.size : counts.get(ids[i]) || 0))};
  });
}
Component({
  behaviors: [require('../../../../../utils/dialogFocus').dialogFocusBehavior],
  options: { styleIsolation: 'apply-shared', multipleSlots: true },
  properties: {
    visible: { type: Boolean, value: false }, title: String,
    options: { type: Array, value: [] }, value: { type: Array, value: [] },
    busy: Boolean, confirmDisabled: Boolean,
    criterion: Boolean, keywordPlaceholder: String, noMatchText: String, emptyText: String,
    filters: {type: null, value: null},
    filteredBulk: Boolean, allowClearAll: Boolean, departments: {type: Array,value: []}
  },
  data: { copy, localeCopy:common, objectMode:true, selection, query:'', filterRows:[], selected:[], rows:[], selectedCountText:'',
    selectedExpanded:false, selectedItems:[], canClear:false, canSelect:false, optionCount:0 },
  observers: {
    'visible,value': function(visible,value) {
      if (!visible) return;
      const available = new Set((this.properties.options || []).map(row => row.id));
      this._activeFilters = new Map();
      this.refresh({selected:[...new Set((value || []).filter(id => available.has(id)))],query:'',selectedExpanded:false,selectedItems:[]});
    },
    'options,departments,criterion,filters': function() { if (this.properties.visible) this.refresh(); }
  },
  methods: {
    noop() {},
    onPickerFilter(e) {
      if (this.properties.busy) return;
      const filter = (this._filters || []).find(item => item.key === e.currentTarget.dataset.filter);
      const index = Number(e.detail.value);
      if (!filter || !Number.isInteger(index) || index < 0 || index >= filter.ids.length) return;
      this._activeFilters.set(filter.key, filter.ids[index]);
      this.refresh();
    },
    onPickerAction(e) {
      const action = e.currentTarget.dataset.action;
      if (action === 'all') this.selectAll();
      if (action === 'clear') this.clear();
      if (action === 'clearAll' && this.properties.allowClearAll && !this.properties.busy) this.updateSelection(new Set());
    },
    onKeywordInput(e) { this.search(e); },
    confirmSelection() { this.confirm(); },
    cancelSelection() { this.cancel(); },
    toggleOption(e) {
      const {key,current} = e.currentTarget.dataset;
      if (!current) return this.toggle({currentTarget:{dataset:{id:key}}});
      if (this.properties.busy) return;
      const ids = new Set(this.data.selected);
      if (ids.delete(key)) this.updateSelection(ids);
    },
    refresh(extra = {}) {
      const selected = new Set(extra.selected || this.data.selected || []);
      const query = (extra.query === undefined ? this.data.query : extra.query).trim().toLowerCase();
      const {options,criterion} = this.properties;
      const filters = makeFilters(this.properties, this._activeFilters);
      this._filters = filters;
      this._activeFilters = new Map(filters.map(filter => [filter.key, filter.ids[filter.index]]));
      const rows = options.filter(row => filters.every(filter => matches(row,filter))
        && (!query || [row.name,row.description,row.groupName,row.departmentName,row.extra].join(' ').toLowerCase().includes(query)))
        .map(row => ({...card(row),id:row.id,removeOnly:row.removeOnly === true,_selected:selected.has(row.id)}));
      const patch = {...extra,filterRows:filterView(filters,options,selected),rows,optionCount:options.length,
        selectedCountText:countText(criterion,selected.size),...this.bulkState(rows,selected)};
      if (extra.selectedExpanded === undefined && this.data.selectedExpanded) {
        patch.selectedItems = options.filter(row => selected.has(row.id)).map(card);
      }
      this.setData(patch);
    },
    bulkState(rows, ids) {
      return {
        canClear:this.properties.filteredBulk ? rows.some(row => ids.has(row.id)) : ids.size > 0,
        canSelect:rows.some(row => !row.removeOnly && !ids.has(row.id))
      };
    },
    search(e) { if (!this.properties.busy) this.refresh({query:e.detail.value || ''}); },
    updateSelection(ids) {
      const patch = {selected:[...ids],selectedCountText:countText(this.properties.criterion,ids.size),
        ...this.bulkState(this.data.rows,ids)};
      const {options} = this.properties;
      if (this._filters && this._filters.some(filter => filter.showCounts)) {
        patch.filterRows = filterView(this._filters,options,ids);
      }
      if (this.data.selectedExpanded) {
        patch.selectedItems = options.filter(row => ids.has(row.id)).map(card);
        patch.selectedExpanded = ids.size > 0;
      }
      this.data.rows.forEach((row,index) => {
        const selected = ids.has(row.id);
        if (row._selected !== selected) patch[`rows[${index}]._selected`] = selected;
      });
      this.setData(patch);
      this.triggerEvent('selectionchange',{count:ids.size});
    },
    toggleSelectedExpanded() {
      if (this.properties.busy || !this.data.selected.length) return;
      const selectedExpanded = !this.data.selectedExpanded;
      const ids = new Set(this.data.selected);
      this.setData({selectedExpanded,selectedItems:selectedExpanded ? this.properties.options.filter(row => ids.has(row.id)).map(card) : []});
    },
    toggle(e) {
      if (this.properties.busy) return;
      const id = e.currentTarget.dataset.id;
      const row = this.data.rows.find(item => item.id === id);
      if (!row) return;
      const ids = new Set(this.data.selected);
      if (!ids.delete(id)) {
        if (row.removeOnly) return;
        ids.add(id);
      }
      this.updateSelection(ids);
    },
    selectAll() {
      if (this.properties.busy) return;
      const ids = new Set(this.data.selected);
      for (const row of this.data.rows) if (!row.removeOnly) ids.add(row.id);
      this.updateSelection(ids);
    },
    clear() {
      if (this.properties.busy) return;
      const ids = new Set();
      if (this.properties.filteredBulk) {
        const visible = new Set(this.data.rows.map(row => row.id));
        for (const id of this.data.selected) if (!visible.has(id)) ids.add(id);
      }
      this.updateSelection(ids);
    },
    cancel() { if(!this.properties.busy)this.triggerEvent('cancel'); },
    confirm() { if(!this.properties.busy && !this.properties.confirmDisabled)this.triggerEvent('confirm',{ids:this.data.selected.slice()}); }
  }
});
