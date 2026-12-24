'use strict';
const copy = require('../../../../../locales/zh-CN/scoringExtension');
const selection = require('../../../../../locales/zh-CN/authorization').configurationCopy.batch;
const common = require('../../../../../locales/zh-CN/personnelPicker');
Component({
  behaviors: [require('../../../../../utils/dialogFocus').dialogFocusBehavior],
  options: { styleIsolation: 'apply-shared', multipleSlots: true },
  properties: {
    visible: { type: Boolean, value: false }, title: String,
    options: { type: Array, value: [] }, value: { type: Array, value: [] },
    busy: Boolean, confirmDisabled: Boolean
  },
  data: { copy, common, selection, query: '',groupIndex:0,groups:[], selected: [], rows: [],selectedCountText:'' },
  observers: {
    'visible,value': function(visible,value) { if(visible) { this.setData({selected:(value || []).filter(id=>(this.properties.options || []).some(row=>row.id===id)),query:'',groupIndex:0});this.refresh(); } },
    options: function() { this.refresh(); }
  },
  methods: {
    noop() {},
    refresh() { const selected=this.data.selected || [],query=(this.data.query || '').trim().toLowerCase(),names=[...new Set((this.properties.options || []).map(row=>row.groupName).filter(Boolean))],groups=[copy.allGroups].concat(names),index=this.data.groupIndex<groups.length?this.data.groupIndex:0; this.setData({groups,groupIndex:index,selectedCountText:copy.selectedObjectCount.replace('{count}',selected.length),rows:(this.properties.options || []).filter(row=>(!index||row.groupName===groups[index])&&[row.name,row.description,row.groupName].join(' ').toLowerCase().includes(query)).map(row=>Object.assign({},row,{selected:selected.includes(row.id)}))}); },
    changeGroup(e){if(this.properties.busy)return;this.setData({groupIndex:Number(e.detail.value)});this.refresh();},
    search(e) { if(this.properties.busy)return;this.setData({query:e.detail.value});this.refresh(); },
    toggle(e) { if(this.properties.busy)return;const id=e.currentTarget.dataset.id;if(!this.properties.options.some(row=>row.id===id))return;const selected=this.data.selected.includes(id)?this.data.selected.filter(key=>key!==id):this.data.selected.concat(id);this.setData({selected});this.refresh();this.triggerEvent('selectionchange',{count:selected.length}); },
    selectAll() { if(this.properties.busy)return;this.setData({selected:Array.from(new Set(this.data.selected.concat(this.data.rows.map(row=>row.id))))});this.refresh();this.triggerEvent('selectionchange',{count:this.data.selected.length}); },
    clear() { if(this.properties.busy)return;this.setData({selected:[]});this.refresh();this.triggerEvent('selectionchange',{count:0}); },
    cancel() { if(!this.properties.busy)this.triggerEvent('cancel'); },
    confirm() { if(!this.properties.busy && !this.properties.confirmDisabled)this.triggerEvent('confirm',{ids:this.data.selected.slice()}); }
  }
});
