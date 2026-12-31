const { pageKeyboardBehavior } = require('../../../../../../utils/pageKeyboard');
const pickerList = require('../../../../../../utils/pickerList');
const personnel = require('../../../../../../locales/zh-CN/personnelPicker');
const workGroupScope = require('../../../../../../utils/workGroupScope');
const relations = require('../../../../../../locales/zh-CN/identityNatureRelations');
const extension = require('../../../../../../locales/zh-CN/scoringExtension');
const { formatDateTextOnly } = require('../../../../../../utils/hrProfileDate');
Component({
  behaviors: [require('../../../../../../utils/operationEvents').use('!onActivityFieldInput onActivityObjectInput'), pageKeyboardBehavior],
  options: { styleIsolation: 'apply-shared' },
  properties: {
    localeCopy: Object,
    scoringExtension: Object,
    authorizationEnforced: Boolean,
    actionCapabilities: Object,
    isSuperAdmin: Boolean,
    user: Object,
    activityForm: Object,
    activityObjectExpandedIndex: { type: Number, value: -1 },
    activityKindOptions: Array,
    activityVisibilityOptions: Array,
    activityVisibilityDictionaries: Object,
    activityVisibilityLoading: Boolean,
    activityVisibilityFailed: Boolean,
    activityVisiblePeople: Array,
    activitySourceTypes: Array,
    activitySourceTypeIndex: Number,
    activitySourceLoading: Boolean,
    activityList: Array,
    activityListNotice: String,
    loadingMap: Object
  },
  data:{personnel,sourceDepartments:{},visibilityGroupRows:[],activityDisplayList:[]},
  observers:{
    'activityVisibilityDictionaries.**':function(dictionaries){
      const names = new Map(pickerList((dictionaries || {}).departments).map(item => [item.id,item.name]));
      const sourceDepartments = {};
      for (const group of pickerList((dictionaries || {}).workGroups)) {
        if (names.has(group.departmentId)) sourceDepartments['g-' + group.id] = names.get(group.departmentId);
      }
      this.setData({sourceDepartments});
    },
    'activityList.**':function(list){
      this.setData({activityDisplayList:pickerList(list).map(item=>Object.assign({},item,{
        startDateText:formatDateTextOnly(item.startDate || ''),
        endDateText:formatDateTextOnly(item.endDate || '')
      }))});
    },
    'activityForm.**, activityVisibilityDictionaries.**':function(form,dictionaries){
      const visibility=(form || {}).visibility;
      const directory=workGroupScope.scopeDirectory(dictionaries || {});
      const dimensions=[['natureIds','natures',relations.nature],['departmentIds','departments',personnel.department],['identityCategoryIds','identities',personnel.identity],['workGroupIds','workGroups',personnel.workGroup]];
      const rows=pickerList((visibility || {}).conditionGroups).map((group,index)=>({
        index,title:extension.visibilityGroups.title.replace('{index}',String(index+1)),
        dimensions:dimensions.map(([key,source,label])=>{
          const selected=pickerList(group[key]);
          const departmentIds=pickerList(group.departmentIds);
          const available=key==='workGroupIds' ? directory.workGroups.filter(item=>
            selected.includes(item.id) || workGroupScope.allowed(departmentIds,item)) : pickerList((dictionaries || {})[source]);
          const missing=selected.filter(id=>!available.some(item=>item.id===id)).map(id=>({id,name:extension.visibilityGroups.unavailableOption}));
          return {key,label,selectedCount:selected.length,options:available.concat(missing).map(item=>({
            id:item.id,name:item.name,selected:selected.includes(item.id),
            departmentName:key==='workGroupIds' ? item.departmentName || '' : ''
          }))};
        })
      }));
      this.setData({visibilityGroupRows:rows});
    }
  },
  methods: {
    toggleActivityObjectEditor(e) { this.triggerEvent('action', { name: 'toggleActivityObjectEditor', dataset: e.currentTarget.dataset, detail: e.detail }); },
    toggleActivityVisibilityCondition(e) { this.triggerEvent('action', { name: 'toggleActivityVisibilityCondition', dataset: e.currentTarget.dataset, detail: e.detail }); },
    removeActivityVisibilityGroup(e) { this.triggerEvent('action', { name: 'removeActivityVisibilityGroup', dataset: e.currentTarget.dataset, detail: e.detail }); },
    addActivityVisibilityGroup(e) { this.triggerEvent('action', { name: 'addActivityVisibilityGroup', dataset: e.currentTarget.dataset, detail: e.detail }); },
    loadActivityVisibilityDictionaries(e) { this.triggerEvent('action', { name: 'loadActivityVisibilityDictionaries', dataset: e.currentTarget.dataset, detail: e.detail }); },
    onActivityFieldInput(e) { this.triggerEvent('action', { name: 'onActivityFieldInput', dataset: e.currentTarget.dataset, detail: e.detail }); },
    onActivityDateChange(e) { this.triggerEvent('action', { name: 'onActivityDateChange', dataset: e.currentTarget.dataset, detail: e.detail }); },
    onActivityKind(e) { this.triggerEvent('action', { name: 'onActivityKind', dataset: e.currentTarget.dataset, detail: e.detail }); },
    loadActivitySourceTypes(e) { this.triggerEvent('action', { name: 'loadActivitySourceTypes', dataset: e.currentTarget.dataset, detail: e.detail }); },
    loadActivitySourceObjects(e) { this.triggerEvent('action', { name: 'loadActivitySourceObjects', dataset: e.currentTarget.dataset, detail: e.detail }); },
    onActivityObjectInput(e) { this.triggerEvent('action', { name: 'onActivityObjectInput', dataset: e.currentTarget.dataset, detail: e.detail }); },
    removeActivityObject(e) { this.triggerEvent('action', { name: 'removeActivityObject', dataset: e.currentTarget.dataset, detail: e.detail }); },
    addActivityObject(e) { this.triggerEvent('action', { name: 'addActivityObject', dataset: e.currentTarget.dataset, detail: e.detail }); },
    onActivityVisibilityMode(e) { this.triggerEvent('action', { name: 'onActivityVisibilityMode', dataset: e.currentTarget.dataset, detail: e.detail }); },
    openActivityVisibility(e) { this.triggerEvent('action', { name: 'openActivityVisibility', dataset: e.currentTarget.dataset, detail: e.detail }); },
    saveActivity(e) { this.triggerEvent('action', { name: 'saveActivity', dataset: e.currentTarget.dataset, detail: e.detail }); },
    startCreateActivity(e) { this.triggerEvent('action', { name: 'startCreateActivity', dataset: e.currentTarget.dataset, detail: e.detail }); },
    setCurrentActivity(e) { this.triggerEvent('action', { name: 'setCurrentActivity', dataset: e.currentTarget.dataset, detail: e.detail }); },
    editActivity(e) { this.triggerEvent('action', { name: 'editActivity', dataset: e.currentTarget.dataset, detail: e.detail }); },
    toggleActivityPause(e) { this.triggerEvent('action', { name: 'toggleActivityPause', dataset: e.currentTarget.dataset, detail: e.detail }); },
    deleteActivity(e) { this.triggerEvent('action', { name: 'deleteActivity', dataset: e.currentTarget.dataset, detail: e.detail }); }
  }
});
