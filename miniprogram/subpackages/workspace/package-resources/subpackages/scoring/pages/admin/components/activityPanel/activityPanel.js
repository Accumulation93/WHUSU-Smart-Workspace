const personnel = require('../../../../../../locales/zh-CN/personnelPicker');
const relations = require('../../../../../../../../../locales/zh-CN/identityNatureRelations');
const extension = require('../../../../../../locales/zh-CN/scoringExtension');
const { formatDateTextOnly } = require('../../../../../../utils/hrProfileDate');
Component({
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
    activityLocating: Boolean,
    activityList: Array,
    loadingMap: Object
  },
  data:{personnel,visibilityGroupRows:[],locationNameText:'',locationAddressText:'',activityDisplayList:[]},
  observers:{
    'activityList.**':function(list){
      this.setData({activityDisplayList:(list || []).map(item=>Object.assign({},item,{
        startDateText:formatDateTextOnly(item.startDate || ''),
        endDateText:formatDateTextOnly(item.endDate || '')
      }))});
    },
    'activityForm.**, activityVisibilityDictionaries.**':function(form,dictionaries){
      const visibility=(form || {}).visibility;
      const location=(form || {}).locationPolicy || {};
      const locationNameText=typeof location.name==='string'?location.name.trim():'';
      const locationAddressText=typeof location.address==='string'?location.address.trim():'';
      const dimensions=[['natureIds','natures',relations.nature],['departmentIds','departments',personnel.department],['identityCategoryIds','identities',personnel.identity],['workGroupIds','workGroups',personnel.workGroup]];
      const rows=((visibility || {}).conditionGroups || []).map((group,index)=>({
        index,title:extension.visibilityGroups.title.replace('{index}',String(index+1)),
        dimensions:dimensions.map(([key,source,label])=>{
          const available=(dictionaries || {})[source] || [];
          const selected=group[key] || [];
          const missing=selected.filter(id=>!available.some(item=>item.id===id)).map(id=>({id,name:extension.visibilityGroups.unavailableOption}));
          return {key,label,selectedCount:selected.length,options:available.concat(missing).map(item=>({id:item.id,name:item.name,selected:selected.includes(item.id)}))};
        })
      }));
      this.setData({visibilityGroupRows:rows,locationNameText,locationAddressText});
    }
  },
  methods: {
    toggleActivityObjectEditor(e) { this.triggerEvent('action', { name: 'toggleActivityObjectEditor', dataset: e.currentTarget.dataset, detail: e.detail }); },
    toggleActivityVisibilityCondition(e) { this.triggerEvent('action', { name: 'toggleActivityVisibilityCondition', dataset: e.currentTarget.dataset, detail: e.detail }); },
    removeActivityVisibilityGroup(e) { this.triggerEvent('action', { name: 'removeActivityVisibilityGroup', dataset: e.currentTarget.dataset, detail: e.detail }); },
    addActivityVisibilityGroup(e) { this.triggerEvent('action', { name: 'addActivityVisibilityGroup', dataset: e.currentTarget.dataset, detail: e.detail }); },
    loadActivityVisibilityDictionaries(e) { this.triggerEvent('action', { name: 'loadActivityVisibilityDictionaries', dataset: e.currentTarget.dataset, detail: e.detail }); },
    chooseActivityLocation(e) { this.triggerEvent('action', { name: 'chooseActivityLocation', dataset: e.currentTarget.dataset, detail: e.detail }); },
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
    onActivityLocationEnabled(e) { this.triggerEvent('action', { name: 'onActivityLocationEnabled', dataset: e.currentTarget.dataset, detail: e.detail }); },
    onActivityLocationInput(e) { this.triggerEvent('action', { name: 'onActivityLocationInput', dataset: e.currentTarget.dataset, detail: e.detail }); },
    locateActivity(e) { this.triggerEvent('action', { name: 'locateActivity', dataset: e.currentTarget.dataset, detail: e.detail }); },
    saveActivity(e) { this.triggerEvent('action', { name: 'saveActivity', dataset: e.currentTarget.dataset, detail: e.detail }); },
    startCreateActivity(e) { this.triggerEvent('action', { name: 'startCreateActivity', dataset: e.currentTarget.dataset, detail: e.detail }); },
    setCurrentActivity(e) { this.triggerEvent('action', { name: 'setCurrentActivity', dataset: e.currentTarget.dataset, detail: e.detail }); },
    editActivity(e) { this.triggerEvent('action', { name: 'editActivity', dataset: e.currentTarget.dataset, detail: e.detail }); },
    toggleActivityPause(e) { this.triggerEvent('action', { name: 'toggleActivityPause', dataset: e.currentTarget.dataset, detail: e.detail }); },
    deleteActivity(e) { this.triggerEvent('action', { name: 'deleteActivity', dataset: e.currentTarget.dataset, detail: e.detail }); }
  }
});
