'use strict';
const appToast = require('../../../../../utils/appToast');
const workGroupScope = require('../../utils/workGroupScope');
const showActionIssue = require('../../utils/actionFeedback');
const copy=require('../../../../../locales/zh-CN/calendar');
const relations=require('../../../../../locales/zh-CN/identityNatureRelations');
const auth = require('../../../../../locales/zh-CN/authorization');
const participantScope = require('../../locales/zh-CN/scoringExtension').participantScope;
const picker = require('../../../../../locales/zh-CN/personnelPicker');
const scopeLabels = { copy, relations, auth, picker, groupMismatch:participantScope.groupMismatch };
const home = require('../../../../../locales/zh-CN/home').text;
const directory=require('../../utils/contactDirectoryView');
const pickerList = require('../../../../../utils/pickerList');
const calendarView=require('../../utils/calendarView');
const { getNavigationBarMetrics } = require('../../../../../utils/navigationBarMetrics');
const dimensions=[{key:'departmentIds',same:'sameDepartment',label:'department',options:'departments'},{key:'identityCategoryIds',same:'sameIdentity',label:'identity',options:'identities'},{key:'workGroupIds',same:'sameWorkGroup',label:'workGroup',options:'workGroups'}];
// 仅还原跨组件传入的列表字段，缺失的岗位资料仍按未知处理。
function calendarMetadata(source) {
  return {
    ...workGroupScope.scopeDirectory(source),
    natures: pickerList(source.natures),
    identities: pickerList(source.identities).map(row => ({ ...row, natureIds: pickerList(row.natureIds) })),
    people: pickerList(source.people).map(person => {
      if (person.assignments == null || Array.isArray(person.assignments)) return person;
      const assignments = pickerList(person.assignments);
      return { ...person, assignments: assignments.length === Object.keys(person.assignments).length ? assignments : null };
    })
  };
}

const idLists = ['personIds', 'natureIds', 'departmentIds', 'identityCategoryIds', 'workGroupIds'];
function calendarClause(row) {
  const clause = { ...row };
  for (const key of idLists) {
    if (row[key] == null || Array.isArray(row[key])) continue;
    const ids = pickerList(row[key]);
    // 非连续键不能当成空条件写回。
    if (typeof row[key] !== 'object' || ids.length !== Object.keys(row[key]).length) return null;
    clause[key] = ids;
  }
  return clause;
}

// 旧选择只在所属条件组中回显，不能成为其他条件组的新候选。
function retainChoices(options, ids, fallback) {
  const missing = new Set(ids || []);
  for (const item of options) missing.delete(item.id);
  return missing.size ? options.concat(Array.from(missing, id => ({ id, name: fallback }))) : options;
}
function identityMatches(item, clause) {
  return clause.sameNature || pickerList(item.natureIds).some(id => (clause.natureIds || []).includes(id));
}
function conditionCatalog(metadata, clause) {
  if (clause.type !== 'scope') return { ...metadata, identities: [] };
  const selected = new Set(clause.identityCategoryIds || []);
  const identities = [];
  for (const item of metadata.identities) {
    if (identityMatches(item, clause)) identities.push(item);
    else if (selected.has(item.id)) {
      const status = item.natureIds.length && (clause.natureIds || []).length ? relations.incompatible : auth.permissionUnavailable;
      identities.push({ ...item, name: auth.dimensionLabel(item.name, status) });
    }
  }
  return {
    ...metadata,
    natures: retainChoices(metadata.natures, clause.natureIds, auth.permissionUnavailable),
    departments: retainChoices(metadata.departments, clause.departmentIds, auth.permissionUnavailable),
    identities: retainChoices(identities, clause.identityCategoryIds, auth.permissionUnavailable)
  };
}
function describeChoices(key, options, values) {
  const label = key === 'natureIds' ? relations.nature : copy.identity;
  const names = new Map(options.map(item => [item.id, item.name]));
  if (!values.length && key === 'natureIds') return relations.selectNatureRequired;
  return auth.dimensionLabel(label, values.length
    ? values.map(id => names.get(id) || auth.permissionUnavailable).join('、') : copy.unlimited);
}

// 目录刷新后原职能组只允许自行取消。所属部门缺失和已确认不在所选部门分别展示。
function selectedGroupView(group, current, departments, clause) {
  if (!current) return group;
  const departmentName = departments.get(current.departmentId);
  if (!departmentName) {
    return { ...group, departmentName: auth.dimensionLabel(auth.fieldLabels.departmentId, auth.permissionUnavailable), unknownDepartment: true };
  }
  if (!clause.sameDepartment && (clause.departmentIds || []).length && !clause.departmentIds.includes(current.departmentId)) {
    return { ...group, highlightDepartment: true };
  }
  return group;
}
function groupConfirmation(dialog, row, next) {
  const groups = row && row.selectedGroups;
  if (!groups || !groups.some(group => group.unknownDepartment)) return dialog.body;
  const describe = list => list.map(group => [
    auth.dimensionLabel(picker.workGroup, group.name),
    group.unknownDepartment ? group.departmentName : auth.dimensionLabel(auth.fieldLabels.departmentId, group.departmentName || auth.permissionUnavailable)
  ].join('\n')).join('\n\n');
  const after = next == null ? auth.dimensionLabel(copy.workGroup, copy.sameWorkGroup)
    : next.length ? describe(groups.filter(group => next.includes(group.id))) : auth.dimensionLabel(copy.workGroup, copy.unlimited);
  return [auth.beforeChange, describe(groups), auth.afterChange, after].join('\n');
}

// 多个条件共用选择器，前一次的确认和取消不能改动重开的窗口。
function stalePicker(data, event) {
  const row = event && event.currentTarget && event.currentTarget.dataset;
  return row && row.pickerRevision != null && Number(row.pickerRevision) !== data.pickerRevision;
}

Component({
  behaviors: [require('../../../../../utils/operationEvents').use('add editSource expand finishSource openGroups openPicker remove same toggle typeChange')],
  options:{styleIsolation:'apply-shared'},
  properties:{value:{type:Array,value:[]},metadata:{type:Object,value:{}},audience:Boolean,participants:Boolean,disabled:Boolean,allowEmpty:Boolean,embedded:Boolean},
  data:{copy,relations,rows:[],types:[],activeIndex:-1,pickerVisible:false,people:[],selected:[],
    pickerRevision:0, groupPicker:null, chooseLabel:picker.choose, expandLabel:picker.expandSelected, collapseLabel:picker.collapseSelected,
    groupSearch:home.search, groupNoMatch:home.noMatchingResults },
  observers:{'value,metadata,audience':function(){this._pendingChoice=null;if(this.data.groupPicker)this.closeGroups();this.rebuild();}},
  lifetimes:{attached:function(){this._visible=true;},detached:function(){this._visible=false;this._scrollPending=null;this._groupTarget=null;}},
  pageLifetimes:{show:function(){this._visible=true;},hide:function(){this._visible=false;this._pendingChoice=null;this._scrollPending=null;if(this.data.groupPicker)this.closeGroups();else this.closePicker();}},
  methods:{
    rebuild:function(){
      const types=this.properties.audience ? ['people','scope'] : ['self','people','scope'];
      const value=this.properties.value.map(calendarClause), metadata=calendarMetadata(this.properties.metadata);
      if (value.includes(null)) {
        this.setData({ rows: [], people: [], pickerVisible: false });
        return showActionIssue('changed');
      }
      const people = directory.peopleOptions(metadata.people);
      const departments=new Map((metadata.departments || []).map(item=>[item.id,item.name]));
      const workGroups = new Map(metadata.workGroups.map(item => [item.id, item]));
      const selectedIds = new Set();
      for (const clause of value) for (const id of clause.personIds || []) selectedIds.add(id);
      const selectedDirectory = metadata.people.filter(person => selectedIds.has(person.personId)).map(person => {
        if (!Array.isArray(person.assignments)) return person;
        const assignments = person.assignments.map(item => {
          const group = workGroups.get(item.workGroupId);
          if (!group || !group.name || !group.departmentId || group.departmentId !== item.departmentId || !item.workGroupName) return item;
          return { ...item, workGroupName:group.name };
        });
        return { ...person, assignments };
      });
      const project = workGroupScope.summaryProjector(metadata, auth.unavailableReference);
      const sourceSummary = (clause, catalog) => {
        const { textClause, selectedGroups } = project(clause);
        const lines = calendarView.participantSourceSummary(textClause, catalog, copy, relations);
        const groups = selectedGroups.map(group => selectedGroupView(group, workGroups.get(group.id), departments, clause));
        return {
          selectedGroups: groups,
          groupWarning: groups.some(group => group.highlightDepartment) ? participantScope.groupMismatch : '',
          summary: selectedGroups.length ? lines.filter(line => line !== copy.participantScopeEmpty) : lines
        };
      };
      const peopleIds=new Set((metadata.people||[]).map(person=>person.personId));
      if (!this._initialized && value.length) { this._initialized=true; const empty=value.findIndex(clause=>clause.type==='people'&&!(clause.personIds||[]).length||clause.type==='scope'&&Array.isArray(clause.natureIds)&&!clause.natureIds.length&&!clause.sameNature); if(empty>=0)this.setData({activeIndex:empty}); }
      const rows=value.map((clause,index)=>{
        const catalog = conditionCatalog(metadata, clause);
        const summary = sourceSummary(clause, catalog);
        const selectedGroups = new Map(summary.selectedGroups.map(group => [group.id, group]));
        return {index,type:clause.type,typeIndex:types.indexOf(clause.type),
        expanded:this.data.activeIndex===index,...summary,
        sameNature:Boolean(clause.sameNature),legacyNature:clause.natureIds==null&&!clause.sameNature,natures:catalog.natures.map(item=>({id:item.id,name:item.name,selected:(clause.natureIds||[]).includes(item.id)})),
        selectedPeople:directory.selectedPeopleRows(clause.personIds,selectedDirectory,copy.staleReferences),
        missingPeople:(clause.personIds||[]).some(id=>!peopleIds.has(id)),
        selectedText:copy.participantPeopleCount.replace('{count}',String((clause.personIds||[]).length)),
        count:(clause.personIds||[]).length,dimensions:dimensions.map(dimension=>({key:dimension.key,same:dimension.same,label:copy[dimension.label],sameLabel:copy[dimension.same],
          summary:clause[dimension.same]?copy[dimension.same]:!(clause[dimension.key]||[]).length?copy.unlimited:(clause[dimension.key]||[]).map(id=>{const option=(catalog[dimension.options]||[]).find(item=>item.id===id);return option?option.name:copy.staleReferences;}).join('、'),
          checked:Boolean(clause[dimension.same]),expanded:Boolean(this._expanded && this._expanded[index+dimension.key]),
          count:(clause[dimension.key]||[]).length,options:(dimension.key === 'identityCategoryIds' ? catalog.identities : directory.scopeOptions(metadata,clause,dimension,auth.unavailableReference))
            .map(option=>{
              const group = dimension.key === 'workGroupIds' && selectedGroups.get(option.id);
              if (group) return { ...group, selected:true };
              return {id:option.id,name:option.name,departmentName:departments.get(option.departmentId) || option.departmentName || '',
                selected:(clause[dimension.key]||[]).includes(option.id)};
            })}))};
      });
      this._types=types;this.setData({rows,people,types:types.map(type=>copy[type==='people'?'choosePeople':type==='scope'?'chooseScope':'self'])},()=>{
        if(this._scrollPending==null)return;
        const index=this._scrollPending;this._scrollPending=null;
        if(this.properties.embedded){this.triggerEvent('reveal',{index});return;}
        this.createSelectorQuery().select('#calendar-source-'+index).boundingClientRect().selectViewport().scrollOffset().exec(result=>{
          if(this._visible===false||this.data.activeIndex!==index||!result[0]||!result[1])return;
          const scrollTop=Math.max(0,result[0].top+result[1].scrollTop-getNavigationBarMetrics().totalHeight);
          wx.pageScrollTo({scrollTop,duration:200});
        });
      });
    },
    publish:function(list){
      if(this.properties.disabled)return;
      const value=list.map(calendarClause);
      if(value.includes(null))return showActionIssue('changed');
      this.triggerEvent('change',{value});
    },
    patch:function(index,work){
      const list=JSON.parse(JSON.stringify(this.properties.value));
      if(!list[index])return;
      list[index]=calendarClause(list[index]);
      if(!list[index])return showActionIssue('changed');
      work(list[index]);
      this.publish(list);
    },
    typeChange:function(e){
      const index=Number(e.currentTarget.dataset.index),type=this._types[Number(e.detail.value)];
      const row=this.properties.value[index];
      if(this.properties.disabled||!type||!row||row.type===type)return;
      const list=this.properties.value.slice();
      list[index]=directory.blankClause(type);
      this.publish(list);
    },
    add:function(e){if(this.properties.disabled)return;const type=e&&e.currentTarget.dataset.type||'scope';this._scrollPending=this.properties.value.length;this.setData({activeIndex:this.properties.value.length});this.publish(this.properties.value.concat(directory.blankClause(type)));},
    editSource:function(e){
      const index=Number(e.currentTarget.dataset.index);
      if(this.properties.disabled||!this.properties.value[index])return;
      this._scrollPending=index;
      this.setData({activeIndex:index},()=>this.rebuild());
    },
    finishSource:function(){this.setData({activeIndex:-1},()=>this.rebuild());},
    remove:function(e){if(this.properties.allowEmpty||this.properties.value.length>1){this.setData({activeIndex:-1});this.publish(this.properties.value.filter((_,i)=>i!==Number(e.currentTarget.dataset.index)));}},
    expand:function(e){const key=e.currentTarget.dataset.index+e.currentTarget.dataset.key;this._expanded=this._expanded||{};this._expanded[key]=!this._expanded[key];this.rebuild();},
    async confirmChoice(index, original, dialog) {
      const metadata = this.properties.metadata;
      const snapshot = JSON.stringify(original);
      const pending = {};
      this._pendingChoice = pending;
      const result = await appToast.showModal(dialog);
      if (this._pendingChoice !== pending) return false;
      this._pendingChoice = null;
      return result.confirm && this._visible !== false && !this.properties.disabled &&
        this.properties.metadata === metadata && this.properties.value[index] === original &&
        JSON.stringify(original) === snapshot;
    },
    toggle:async function(e){
      const {index,key,id}=e.currentTarget.dataset,original=this.properties.value[Number(index)];
      if(this.properties.disabled||this._visible===false||!original||original.type!=='scope')return;
      const source=calendarClause(original);
      if(!source)return showActionIssue('changed');
      if (!['departmentIds', 'workGroupIds', 'natureIds', 'identityCategoryIds'].includes(key)) return;
      const values=source[key]||[],next=values.includes(id)?values.filter(value=>value!==id):values.concat(id);
      if (key === 'departmentIds' || key === 'workGroupIds') {
        const metadata = this.properties.metadata;
        const change = directory.scopeChange(workGroupScope.scopeDirectory(metadata), source, key, id, scopeLabels);
        if (!change) return showActionIssue('changed');
        if (change.dialog) {
          const content = key === 'workGroupIds' ? groupConfirmation(change.dialog, this.data.rows[index], next) : change.dialog.body;
          if (!await this.confirmChoice(index, original, { ...change.dialog, content })) return;
        }
        if (this._visible === false || this.properties.metadata !== metadata || this.properties.value[Number(index)] !== original) return;
        return this.patch(Number(index), clause => Object.assign(clause, change.patch));
      }
      const nature = key === 'natureIds', metadata = this.properties.metadata;
      const identities = pickerList(metadata.identities);
      const options = nature ? pickerList(metadata.natures) : identities;
      const valid = options.some(item => item.id === id && (nature || identityMatches(item, source)));
      if (!values.includes(id) && (!valid || (!nature && source.sameIdentity))) return showActionIssue('changed');
      const invalid = nature && valid ? identities.filter(item => {
        const allowed = pickerList(item.natureIds);
        return allowed.length && (source.identityCategoryIds || []).includes(item.id) && !allowed.some(value => next.includes(value));
      }) : [];
      if (!valid || (!nature && !next.length)) {
        const content = [auth.beforeChange, describeChoices(key, options, values), auth.afterChange, describeChoices(key, options, next)].join('\n');
        if (!await this.confirmChoice(index, original, { title:auth.removeCondition, content, confirmText:picker.confirm, cancelText:picker.cancelSelection })) return;
      }
      if (invalid.length && !await this.confirmChoice(index, original, {
        title: relations.incompatibleSelectionTitle, content: [relations.incompatibleSelectionHelp].concat(invalid.map(item => item.name)).join('\n'),
        confirmText: relations.clearIncompatibleSelection, cancelText: copy.cancel
      })) return;
      this.patch(Number(index),clause=>{clause[key]=next;if(key==='natureIds'){delete clause.sameNature;clause.identityCategoryIds=(clause.identityCategoryIds||[]).filter(value=>!invalid.some(item=>item.id===value));}});
    },
    same: async function(e) {
      const { index, key, same } = e.currentTarget.dataset;
      const enabled = Boolean(e.detail.value);
      if (this.properties.disabled || this.properties.audience || this._visible === false) return;
      const original = this.properties.value[Number(index)], metadata = this.properties.metadata;
      const source = original && calendarClause(original);
      if (!source || source.type !== 'scope') return showActionIssue('changed');
      if (key !== 'departmentIds' && key !== 'workGroupIds') {
        const nature = key === 'natureIds';
        if ((!nature && key !== 'identityCategoryIds') || same !== (nature ? 'sameNature' : 'sameIdentity') || Boolean(source[same]) === enabled) return;
        if ((source[key] || []).length || !enabled) {
          const options = pickerList(nature ? metadata.natures : metadata.identities);
          const relative = nature ? relations.calendarSameNatureSummary : copy.sameIdentity;
          const before = enabled ? describeChoices(key, options, source[key]) : relative;
          const after = enabled ? relative : describeChoices(key, options, []);
          const field = nature ? 'sameNature' : 'dimensions[' + dimensions.findIndex(item => item.key === key) + '].checked';
          this.setData({ ['rows[' + index + '].' + field]: Boolean(source[same]) });
          if (!await this.confirmChoice(index, original, { title:nature ? relations.nature : copy.identity,
            content:[auth.beforeChange, before, auth.afterChange, after].join('\n'),
            confirmText:picker.confirm, cancelText:picker.cancelSelection }) || this.properties.audience) return;
        }
        return this.patch(Number(index), clause => { clause[same] = enabled; clause[key] = []; });
      }
      const change = directory.relativeScopeChange(workGroupScope.scopeDirectory(metadata), source, key, enabled, scopeLabels);
      if (!change) return;
      if (change.dialog) {
        const dimension = dimensions.findIndex(item => item.key === key);
        if (this.data.rows[index]) this.setData({ ['rows[' + index + '].dimensions[' + dimension + '].checked']: Boolean(source[same]) });
        const content = key === 'workGroupIds' && enabled ? groupConfirmation(change.dialog, this.data.rows[index], null) : change.dialog.body;
        if (!await this.confirmChoice(index, original, { ...change.dialog, content }) ||
          this.properties.audience || !change.current(calendarClause(original))) return;
      }
      this.patch(Number(index), clause => Object.assign(clause, change.patch));
    },
    openGroups(e) {
      if (this.properties.disabled || this.data.pickerVisible || this.data.groupPicker || this._visible === false) return;
      const index = Number(e.currentTarget.dataset.index);
      const source = this.properties.value[index], metadata = this.properties.metadata;
      const dialog = source && directory.groupPicker(workGroupScope.scopeDirectory(metadata), calendarClause(source), scopeLabels);
      if (!dialog) return showActionIssue('changed');
      this._pendingChoice = null;
      this._groupTarget = { index, source, metadata, snapshot:JSON.stringify(source) };
      this.setData({ groupPicker:dialog, pickerRevision:this.data.pickerRevision + 1 });
      this.triggerEvent('pickerchange', { visible:true });
    },
    closeGroups(event) {
      if (stalePicker(this.data, event)) return;
      this._groupTarget = null;
      this.setData({ groupPicker:null });
      this.triggerEvent('pickerchange', { visible:false });
    },
    async confirmGroups(e) {
      if (stalePicker(this.data, e)) return;
      const target = this._groupTarget;
      if (!target || !this.data.groupPicker) return;
      const { index, source, metadata, snapshot } = target;
      this.closeGroups();
      if (this.properties.disabled || this._visible === false || this.properties.metadata !== metadata ||
          this.properties.value[index] !== source || JSON.stringify(source) !== snapshot) return showActionIssue('changed');
      const change = directory.groupPickerChange(workGroupScope.scopeDirectory(metadata), calendarClause(source), e.detail.ids, scopeLabels);
      if (!change) return showActionIssue('changed');
      if (!change.patch || change.dialog && !await this.confirmChoice(index, source, { ...change.dialog, content:change.dialog.body })) return;
      this.patch(index, clause => Object.assign(clause, change.patch));
    },
    openPicker:function(e){
      if (this.properties.disabled || this.data.pickerVisible || this.data.groupPicker || this._visible === false) return;
      this._pendingChoice = null;
      const index = Number(e.currentTarget.dataset.index), source = this.properties.value[index];
      if (!source || source.type !== 'people') return showActionIssue('changed');
      const selected = pickerList(source.personIds);
      this._pickerTarget = { index, source, snapshot:JSON.stringify(selected) };
      this.setData({pickerVisible:true,selected,pickerRevision:this.data.pickerRevision + 1});
      this.triggerEvent('pickerchange',{visible:true});
    },
    closePicker:function(e){
      if (stalePicker(this.data, e)) return;
      this._pickerTarget = null;
      this.setData({pickerVisible:false,selected:[]});
      this.triggerEvent('pickerchange',{visible:false});
    },
    confirmPicker:function(e){
      if (stalePicker(this.data, e)) return;
      const target = this._pickerTarget;
      if (!target || !this.data.pickerVisible || this._visible === false) return;
      const row = this.properties.value[target.index];
      const ids = e.detail.items.map(item => item.personId || item.id);
      const people = new Set(pickerList(this.properties.metadata.people).map(item => item.personId));
      if (this.properties.disabled || row !== target.source || row.type !== 'people' ||
          JSON.stringify(pickerList(row.personIds)) !== target.snapshot || ids.some(id => !people.has(id))) {
        this.closePicker();
        return showActionIssue('changed');
      }
      this.setData({activeIndex:-1});
      this.patch(target.index, clause => { clause.personIds = ids; });
      this.closePicker();
    }
  }
});
