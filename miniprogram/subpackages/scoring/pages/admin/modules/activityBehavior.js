const appToast = require('../../../../../utils/appToast');
const homeCopy = require('../../../../../locales/zh-CN/home').text;
const pickerList = require('../../../../../utils/pickerList');
const workGroupScope = require('../../../../../utils/workGroupScope');
const showActionIssue = require('../../../../../utils/actionFeedback');
const localeCopy = require('../../../../../locales/zh-CN/generated/subpackages/scoring/pages/admin/modules/activityBehavior');
// Behavior: activity tab — auto-extracted from admin.js
// Zero functional changes. All methods preserved exactly.
const extension = require('../../../../../locales/zh-CN/scoringExtension');
const utils = require('./adminUtils');
const { revealScoringEditor } = require('./editorNavigation');
const orgSession = require('../../../../../utils/orgSession');
const { createResultError } = require('../../../../../utils/api');
const { emptyActivityForm } = utils;
const pickerCopy = require('../../../../../locales/zh-CN/personnelPicker');

// 活动选择和规则列表是两次独立读取。切换时先作废旧规则请求，再一起替换表单、候选和已选项。
function resetActivityRules(page) {
  orgSession.beginRequest(page, 'ruleList');
  // 活动目录也可能自动替换当前活动。即使之后切回，旧确认和回读仍须失效。
  orgSession.beginRequest(page, 'ruleSave');
  orgSession.beginRequest(page, 'saveRuleCategory');
  orgSession.beginRequest(page, 'batchSaveRules');
  page._rulePickerRequest = null;
  page._ruleCriterion = null;
  page._scoringEditorNavigationRevision = (page._scoringEditorNavigationRevision || 0) + 1;
  const all = pickerCopy.all;
  return {
    'loadingMap.rules': false,
    ruleForm: utils.emptyRuleForm(true), rulesLoadedFor: '', ruleActivityUnknownRatioMaxPercent: '',
    ruleList: [], ruleListView: [], selectedRuleIds: [], selectedRuleIdMap: {}, visibleRuleAllSelected: false,
    ruleFilters: { department: all, identity: all }, ruleFilterOptions: { departments: [all], identities: [all] },
    objectiveReady: false, objectiveCategories: [], objectiveByRule: {},
    ruleScorerPicker: false, rulePickingTarget: false, ruleScorerOptions: [], ruleScorerValue: [],
    ruleObjectPicker: false, ruleObjectOptions: [], ruleObjectValue: [], ruleObjectFilters: null, ruleCriterionTitle: '',
    ruleTemplateList: [], ruleWorkGroups: [], ruleNatureList: [], ruleAssignments: [], ruleObjects: [],
    ruleNatureNameMap: {}, ruleScorerNatureOptions: [], ruleTargetNatureOptions: [],
    ruleScorerIdentities: [], ruleTargetIdentities: [], ruleScorerCount: '', ruleTargetCount: '',
    ruleObjectNames: [], ruleObjectNameMap: {}, ruleObjectDepartmentMap: {}, ruleGroupSummary: '',
    ruleTargetPeople: [], ruleScorerPeople: [], ruleScorerRows: [], ruleTargetRows: [], ruleTargetSummaries: [],
    clauseTemplateInlineEditIndex: -1, templateConfigScrollTop: 0
  };
}

function sourceOptions(type, rows, dictionaries) {
  const options = rows.map(row => ({ ...row, id:row.sourceId }));
  if (type !== 'hr.workGroups') return {activitySourceObjects:options, activitySourceFilters:null};
  const departments = pickerList((dictionaries || {}).departments);
  const names = new Map(departments.map(item => [item.id, item.name]));
  const groupIds = new Map(pickerList((dictionaries || {}).workGroups).map(item => [item.id, item.departmentId]));
  const visible = new Set();
  // 字典只补充已获准选择的职能组。活动中另设的对象分组保持原值。
  for (const row of options) {
    const departmentId = groupIds.get(row.sourceId);
    if (!names.has(departmentId)) continue;
    row.departmentId = departmentId;
    row.departmentName = names.get(departmentId);
    visible.add(departmentId);
  }
  const choices = departments.filter(item => visible.has(item.id));
  return {
    activitySourceObjects:options,
    activitySourceFilters:choices.length ? [{key:'departmentId',label:pickerCopy.department,options:choices}] : []
  };
}

function visibilityPerson(row) {
  const position={assignmentNatureLabel:row.assignmentNatureLabel || row.assignmentNatureName || row.natureName || '',identityCategory:row.identityCategoryName || row.identityCategory || row.identity || '',department:row.departmentName || row.department || '',workGroup:row.workGroupName || row.workGroup || ''};
  const known=position.identityCategory || position.department || position.workGroup;
  return Object.assign({},row,{positions:known?[position]:[],positionNotice:known?'':extension.unavailableAssignmentHelp});
}

function pickerIssue(page, source) {
  const data = page.data;
  const form = data.activityForm;
  if (page._pageVisible === false || (data.activeTab && data.activeTab !== 'activities')
    || (data.loadingMap || {}).saveActivity) return 'stale';
  if (!form || (source ? form.targetKind !== 'object' : (form.visibility || {}).mode !== 'specified')) return 'changed';
  if (data.authorizationEnforced && !(data.actionCapabilities || {})[form.id ? 'scoring.activities.update' : 'scoring.activities.create']) return 'forbidden';
  return '';
}

// 两个入口共用同一层弹窗。后开的选择、换草稿和离开面板都会使前一次读取失效。
function beginActivityPicker(page, source) {
  const issue = pickerIssue(page, source);
  if (issue) {
    if (issue !== 'stale') showActionIssue(issue);
    return null;
  }
  if (page._activityPicker) page.setData(page.activityPickerReset());
  const request = orgSession.beginRequest(page, 'activityPicker');
  const revision = page._activityDraftRevision;
  const id = page.data.activityForm.id;
  const current = () => page._activityPicker === current && orgSession.isRequestCurrent(page, request)
    && revision === page._activityDraftRevision && !pickerIssue(page, source) && id === page.data.activityForm.id;
  page._activityPicker = current;
  return current;
}

module.exports = Behavior({
  behaviors: [require('../../../../../utils/operationEvents').use('!activityPickerReset closeActivitySourcePicker closeActivityVisibility confirmActivitySourcePicker confirmActivityVisibility finishActivitySave loadActivityList onActivityFieldInput onActivityObjectInput onActivityPanelAction resetActivityForm resumeActivitySave selectManagedActivity')],
  data: { activityObjectExpandedIndex:-1, scoringExtension:extension, activityKindOptions:[extension.person,extension.object],activityVisibilityOptions:[extension.visibilityAll,extension.visibilityRestricted], activityVisibilityDictionaries:{},activityVisibilityLoading:false,activityVisibilityFailed:false, activityVisibilityPicker:false, activityVisibilityValue:[], activitySourcePicker:false, activitySourceLoading:false, activitySourceTypes:[],activitySourceTypeIndex:0,activitySourceObjects:[],activitySourceFilters:null,activitySourceValue:[], activityCandidates:[], activityVisiblePeople:[] },
  methods: {
    onActivityPanelAction(e) {
      const value=e.detail || {};
      const forwarded={currentTarget:{dataset:value.dataset || {}},detail:value.detail || {}};
      switch(value.name) {
        case 'onActivityFieldInput': return this.onActivityFieldInput(forwarded);
        case 'onActivityDateChange': return this.onActivityDateChange(forwarded);
        case 'onActivityKind': return this.onActivityKind(forwarded);
        case 'loadActivitySourceTypes': return this.loadActivitySourceTypes(forwarded);
        case 'loadActivitySourceObjects': return this.loadActivitySourceObjects(forwarded);
        case 'onActivityObjectInput': return this.onActivityObjectInput(forwarded);
        case 'removeActivityObject': return this.removeActivityObject(forwarded);
        case 'toggleActivityObjectEditor': return this.toggleActivityObjectEditor(forwarded);
        case 'addActivityObject': return this.addActivityObject(forwarded);
        case 'onActivityVisibilityMode': return this.onActivityVisibilityMode(forwarded);
        case 'openActivityVisibility': return this.openActivityVisibility(forwarded);
        case 'loadActivityVisibilityDictionaries': return this.loadActivityVisibilityDictionaries(forwarded);
        case 'addActivityVisibilityGroup': return this.addActivityVisibilityGroup(forwarded);
        case 'removeActivityVisibilityGroup': return this.removeActivityVisibilityGroup(forwarded);
        case 'toggleActivityVisibilityCondition': return this.toggleActivityVisibilityCondition(forwarded);
        case 'saveActivity': return this.saveActivity(forwarded);
        case 'startCreateActivity': return this.startCreateActivity(forwarded);
        case 'setCurrentActivity': return this.setCurrentActivity(forwarded);
        case 'editActivity': return this.editActivity(forwarded);
        case 'toggleActivityPause': return this.toggleActivityPause(forwarded);
        case 'deleteActivity': return this.deleteActivity(forwarded);
        default: return;
      }
    },
    async selectManagedActivity(e) {
      const id=e.detail.activityId;if(!id || id===this.data.currentActivityId || this.data.objectiveBusy || (this.data.loadingMap || {}).activities || (this.scoringOperationPending && this.scoringOperationPending()))return;
      const next=this.data.activityList.find(row=>row.id===id);if(!next)return;
      const previousId = this.data.currentActivityId;
      const draft = this.data.ruleForm || {};
      if (draft.id || draft.scorerDepartmentId || draft.isRuleClauseEditorVisible || (draft.scorerAssignmentIds || []).length
        || draft.allowSelfAssessment === false || draft.scorerUnknownRatioMaxPercent
        || Object.values(draft.scorerCriteria || {}).some(value => value !== null) || (draft.clauses || []).length) {
        const request = orgSession.beginRequest(this, 'switchManagedActivity');
        const decision = await new Promise(resolve => appToast.showModal({
          title: extension.switchActivityTitle, content: extension.switchActivityConfirm,
          success: resolve, fail: () => resolve({confirm:false})
        }));
        if (!decision.confirm || !orgSession.isRequestCurrent(this, request) || this.data.currentActivityId !== previousId
          || this.data.ruleForm !== draft || !this.data.activityList.includes(next)) return;
      }
      this.setData({
        activityObjectExpandedIndex: -1, currentActivityId: id, currentActivityName: next.name,
        currentActivityTargetKind: next.targetKind || 'person', currentActivityObjects: next.objects || [],
        ...resetActivityRules(this)
      });
      if (typeof this.clearScoreResultsState === 'function') this.clearScoreResultsState();
      if (this.data.activeTab === 'rules') await this.loadRuleList();
      if (this.data.activeTab === 'results') await this.loadScoreResults();
    },
    activityPickerReset() {
      this._activityPicker = null;
      return {
        activityVisibilityPicker: false, activityVisibilityValue: [], activityCandidates: [],
        activitySourcePicker: false, activitySourceValue: [], activitySourceObjects: [], activitySourceFilters: null,
        activitySourceLoading: false
      };
    },
    onActivityKind(e) {
      if ((this.data.loadingMap || {}).saveActivity) return;
      this.setData({ ...this.activityPickerReset(), 'activityForm.targetKind': Number(e.detail.value) === 1 ? 'object' : 'person' });
    },
    addActivityObject() { if(!(this.data.loadingMap || {}).saveActivity)this.setData({activityObjectExpandedIndex:(this.data.activityForm.objects || []).length,'activityForm.objects':(this.data.activityForm.objects || []).concat({name:'',description:'',groupName:''})}); },
    toggleActivityObjectEditor(e) { if((this.data.loadingMap || {}).saveActivity)return;const index=Number(e.currentTarget.dataset.index);if(!(this.data.activityForm.objects || [])[index])return;this.setData({activityObjectExpandedIndex:this.data.activityObjectExpandedIndex===index?-1:index}); },
    onActivityObjectInput(e) { const {index,field}=e.currentTarget.dataset;if(!['name','description','groupName'].includes(field)||(this.data.loadingMap || {}).saveActivity)return;this.setData({['activityForm.objects['+Number(index)+'].'+field]:e.detail.value}); },
    removeActivityObject(e) { const index=Number(e.currentTarget.dataset.index),form=this.data.activityForm;if((this.data.loadingMap || {}).saveActivity)return;appToast.showModal({title:extension.deleteObject,content:extension.objectDeleteConfirm,success:result=>{if(result.confirm && this.data.activityForm===form && !(this.data.loadingMap || {}).saveActivity)this.setData({activityObjectExpandedIndex:this.data.activityObjectExpandedIndex===index?-1:this.data.activityObjectExpandedIndex>index?this.data.activityObjectExpandedIndex-1:this.data.activityObjectExpandedIndex,'activityForm.objects':form.objects.filter((_,i)=>i!==index)});}}); },
    onActivityVisibilityMode(e) {
      if ((this.data.loadingMap || {}).saveActivity) return;
      const mode = Number(e.detail.value) === 1 ? 'specified' : 'all';
      this.setData({ ...this.activityPickerReset(), 'activityForm.visibility': {
        assignmentIds: [], conditionGroups: [], ...this.data.activityForm.visibility, mode
      } });
      if (mode === 'specified') this.loadActivityVisibilityDictionaries();
    },
    async loadActivityVisibilityDictionaries() {
      const request=orgSession.beginRequest(this,'activityVisibilityDictionaries'),revision=this._activityDraftRevision;
      this.setData({activityVisibilityLoading:true,activityVisibilityFailed:false});
      try {
        const result=await this.callCloud('getScoreActivityCandidates',{activityId:this.data.activityForm.id || undefined});
        if(!orgSession.isRequestCurrent(this,request)||revision!==this._activityDraftRevision)return;
        if(result.status!=='success'||!result.dictionaries)throw new Error();
        this.setData({activityVisibilityDictionaries:result.dictionaries,activityVisibilityLoading:false});
      }catch(_){if(orgSession.isRequestCurrent(this,request)&&revision===this._activityDraftRevision)this.setData({activityVisibilityLoading:false,activityVisibilityFailed:true});}
    },
    addActivityVisibilityGroup() {
      if((this.data.loadingMap || {}).saveActivity)return;
      const groups=(this.data.activityForm.visibility.conditionGroups || []).concat({natureIds:[],departmentIds:[],identityCategoryIds:[],workGroupIds:[]});
      this.setData({'activityForm.visibility.conditionGroups':groups});
      this.loadActivityVisibilityDictionaries();
    },
    removeActivityVisibilityGroup(e) {
      if((this.data.loadingMap || {}).saveActivity)return;
      this.setData({'activityForm.visibility.conditionGroups':(this.data.activityForm.visibility.conditionGroups || []).filter((_,index)=>index!==Number(e.currentTarget.dataset.index))});
    },
    toggleActivityVisibilityCondition(e) {
      const editable=()=>{
        const data=this.data;
        if(this._pageVisible===false || (data.loadingMap || {}).saveActivity || data.activityVisibilityLoading || data.activityVisibilityFailed)return false;
        if(!data.activityForm || !data.activityForm.visibility || data.activityForm.visibility.mode==='all')return false;
        if(data.authorizationEnforced)return !!(data.actionCapabilities || {})[data.activityForm.id?'scoring.activities.update':'scoring.activities.create'];
        return data.isSuperAdmin || !!((data.user || {}).permissions || {})['scoring.activities'];
      };
      if(!editable())return;
      const {index,key,id}=e.currentTarget.dataset;
      if(!['natureIds','departmentIds','identityCategoryIds','workGroupIds'].includes(key))return;
      const visibility=this.data.activityForm.visibility;
      const source=visibility.conditionGroups;
      const conditions=pickerList(source);
      const group=conditions[Number(index)];
      if(!group)return;
      const values=pickerList(group[key]);
      if(group[key]!=null && !Array.isArray(group[key]) && Object.keys(group[key]).length!==values.length)return showActionIssue('changed');
      const dictionaries=this.data.activityVisibilityDictionaries || {};
      const available=pickerList(dictionaries.workGroups);
      const chosen=values.includes(id);
      if(!chosen){
        const match=key==='workGroupIds' ? available.find(item=>item.id===id) : null;
        if(key==='workGroupIds' && (!match || !workGroupScope.allowed(group.departmentIds,match)))return showActionIssue('changed');
        if(key==='departmentIds' && !pickerList(dictionaries.departments).some(item=>item.id===id))return showActionIssue('changed');
      }
      const next=chosen?values.filter(value=>value!==id):values.concat(id);
      const commit=kept=>{
        if(!editable() || this.data.activityForm.visibility!==visibility || visibility.conditionGroups!==source ||
          this.data.activityVisibilityDictionaries!==dictionaries)return;
        const groups=conditions.slice();
        groups[Number(index)]={...group,[key]:next};
        if(key==='departmentIds' && kept!==group.workGroupIds)groups[Number(index)].workGroupIds=kept;
        this.setData({'activityForm.visibility.conditionGroups':groups});
      };
      if(key==='departmentIds'){
        const directory=workGroupScope.scopeDirectory(dictionaries);
        return workGroupScope.reconcile(next,group.workGroupIds,directory.workGroups,commit,directory.departments);
      }
      commit();
    },
    async openActivityVisibility() {
      const current = beginActivityPicker(this, false);
      if (!current) return;
      const id = this.data.activityForm.id;
      try {
        const result=await this.callCloud('getScoreActivityCandidates',{activityId:id || undefined});
        if(!current())return;
        if(!result || result.status!=='success' || !Array.isArray(result.assignments))throw new Error();
        this.setData({
          activityCandidates:result.assignments,
          activityVisibilityValue:(this.data.activityForm.visibility.assignmentIds || []).slice(),
          activityVisibilityPicker:true
        });
      } catch(error) {
        if(current())appToast.showModal({title:extension.visibility,content:extension.visibilityLoadFailed,showCancel:false});
      }
    },
    closeActivityVisibility() { this.setData(this.activityPickerReset()); },
    confirmActivityVisibility(e) {
      if (!this.data.activityVisibilityPicker || !this._activityPicker || !this._activityPicker()) return;
      this.setData({
        ...this.activityPickerReset(),
        'activityForm.visibility': { ...this.data.activityForm.visibility, assignmentIds: e.detail.items.map(row => row.assignmentId) },
        activityVisiblePeople: e.detail.items.map(visibilityPerson)
      });
    },
    async loadActivitySourceTypes() {
      if (this.data.activitySourceLoading) return;
      const current = beginActivityPicker(this, true);
      if (!current) return;
      const id = this.data.activityForm.id;
      this.setData({activitySourceLoading:true});
      try { const result=await this.callCloud('getScoreObjectCandidates',{activityId:id || undefined});
        if (!current()) return;
        if(result.status!=='success')throw new Error();
        const types=(result.types || []).map(value=>({value,label:extension.sourceTypes[value]}));
        this.setData({activitySourceTypes:types,activitySourceTypeIndex:0});
        if(!types.length)appToast.showToast({title:extension.noSourceTypes,icon:'none'});
      }catch(error){if(current())appToast.showModal({title:extension.systemObjects,content:extension.sourceLoadFailed,showCancel:false});}
      finally{if(this._activityPicker === current){this._activityPicker = null;this.setData({activitySourceLoading:false});}}
    },
    async loadActivitySourceObjects(e) {
      if (this.data.activitySourceLoading) return;
      const current = beginActivityPicker(this, true);
      if (!current) return;
      const index=Number(e.detail.value),type=this.data.activitySourceTypes[index];
      if (!type) {
        this._activityPicker = null;
        return showActionIssue('changed');
      }
      const id = this.data.activityForm.id;
      this.setData({activitySourceLoading:true,activitySourceTypeIndex:index});
      try { let after='',rows=[];do { const result=await this.callCloud('getScoreObjectCandidates',{activityId:id || undefined,sourceType:type.value,after});
        if (!current()) return;
        if(result.status!=='success'||(result.hasMore&&(!result.nextAfter||result.nextAfter===after)))throw new Error();
        rows=rows.concat(result.items || []);after=result.hasMore?result.nextAfter:'';
      }while(after);
      if (type.value === 'hr.workGroups' && rows.length && !(this.data.activityVisibilityDictionaries || {}).workGroups) {
        await this.loadActivityVisibilityDictionaries();
        if (!current()) return;
      }
      this.setData({ ...sourceOptions(type.value,rows,this.data.activityVisibilityDictionaries),
        activitySourceValue:[],activitySourcePicker:true });
      }catch(error){if(current())appToast.showModal({title:extension.systemObjects,content:extension.sourceLoadFailed,showCancel:false});}
      finally{if(this._activityPicker === current)this.setData({activitySourceLoading:false});}
    },
    closeActivitySourcePicker(){this.setData(this.activityPickerReset());},
    confirmActivitySourcePicker(e){
      if (!this.data.activitySourcePicker || !this._activityPicker || !this._activityPicker()) return;
      const previous=this.data.activityForm.objects || [],ids=e.detail.ids || [];
      const added=this.data.activitySourceObjects.filter(row=>ids.indexOf(row.id)>=0&&!previous.some(old=>old.sourceType===row.sourceType&&old.sourceId===row.sourceId)).map(row=>({sourceType:row.sourceType,sourceId:row.sourceId,name:row.name,groupName:'',description:''}));
      this.setData({...this.activityPickerReset(),activityObjectExpandedIndex:-1,'activityForm.objects':previous.concat(added)});
    },
    async loadActivityList() {
      const request = orgSession.beginRequest(this, 'adminActivities');
      this.setLoading('activities', true);
      try {
        const { activeTab, canReadScoreTasks, canReadScoreResults } = this.data;
        let purpose = ['rules', 'results', 'templates'].includes(activeTab) ? activeTab : 'activities';
        // 仅能查看完成情况时，活动目录按获准查看的评分岗位查询。
        if (purpose === 'results' && canReadScoreTasks && !canReadScoreResults) purpose = 'tasks';
        const result = purpose === 'activities'
          ? await this.callCloud('listScoreActivities', {})
          : await this.callCloud('listAccessibleScoreActivities', { purpose });
        if (!orgSession.isRequestCurrent(this, request)) return;
        if (!result || result.status !== 'success' || !Array.isArray(result.list)) {
          const error = createResultError(result, localeCopy.copy_8b63ce8619);
          error.status = result && result.status ? result.status : 'error';
          throw error;
        }
        const previousActivityId = this.data.currentActivityId
          || (this.data.activityListNotice && this._rulesBeforeDirectoryFailure);
        const currentActivity = result.list.find(item=>item.id===previousActivityId) || result.list.find(item=>item.isCurrent) || result.list[0] || {};
        // 目录请求失败保留草稿，下一次查询成功后再判断原活动是否已被替换。
        this._rulesBeforeDirectoryFailure = '';
        this.setData({
          ...(previousActivityId && previousActivityId !== currentActivity.id ? resetActivityRules(this) : {}),
          activityList: result.list,
          activityListNotice: purpose === 'activities' && !result.list.length ? homeCopy.noActivity : '',
          currentActivityId: currentActivity.id || '', defaultActivityId:result.currentActivityId || '',
          currentActivityName: currentActivity.name || '', currentActivityTargetKind:currentActivity.targetKind || 'person',currentActivityObjects:currentActivity.objects || []
        });
        // 原活动已不在可见目录时，自动改选也要清掉上一活动的筛选与明细。
        const replaced = previousActivityId && previousActivityId !== currentActivity.id;
        if ((!currentActivity.id || replaced) && typeof this.clearScoreResultsState === 'function') {
          this.clearScoreResultsState();
        }
      } catch (error) {
        if (!orgSession.isRequestCurrent(this, request) || (error && error.silent)) return;
        if (this.data.currentActivityId) this._rulesBeforeDirectoryFailure = this.data.currentActivityId;
        this.setData({ activityList: [], activityListNotice: localeCopy.copy_8b63ce8619, currentActivityId: '', currentActivityName: '' });
        if (typeof this.clearScoreResultsState === 'function') this.clearScoreResultsState();
        appToast.showToast({
          title: localeCopy.copy_8b63ce8619,
          icon: 'none'
        });
      } finally {
        if (orgSession.isRequestCurrent(this, request)) this.setLoading('activities', false);
      }
    },

    onActivityFieldInput(e) {
      if ((this.data.loadingMap || {}).saveActivity) return;
      const { field } = e.currentTarget.dataset;
      const rawValue = e.detail.value;
      const value = field === 'description' ? rawValue : rawValue.trim();
      this.setData({
        activityForm: {
          ...this.data.activityForm,
          [field]: value
        }
      });
    },

    onActivityDateChange(e) {
      if ((this.data.loadingMap || {}).saveActivity) return;
      const { field } = e.currentTarget.dataset;
      const value = e.detail.value;
      this.setData({
        activityForm: {
          ...this.data.activityForm,
          [field]: value
        }
      });
    },

    resetActivityForm() {
      this._activityDraftRevision=(this._activityDraftRevision || 0)+1;
      this.setData({
        ...this.activityPickerReset(), activitySourceTypes: [], activitySourceTypeIndex: 0,
        activityObjectExpandedIndex:-1,activityVisibilityDictionaries:{},activityVisibilityLoading:false,activityVisibilityFailed:false,activityForm: emptyActivityForm(),activityVisiblePeople:[]
      });
    },

    async editActivity(e) {
      const index = Number(e.currentTarget.dataset.index);
      if ((this.data.loadingMap || {}).saveActivity) return;
      const item = this.data.activityList[index];
      if (!item) {
        return showActionIssue('changed');
      }

      const revision=(this._activityDraftRevision || 0)+1;
      this._activityDraftRevision=revision;
      this.setData({
        ...this.activityPickerReset(), activitySourceTypes: [], activitySourceTypeIndex: 0,
        activityObjectExpandedIndex:-1,activityVisibilityDictionaries:{},activityVisibilityLoading:false,activityVisibilityFailed:false,
        activityForm: {
          id: item.id,
          hadObjects: item.targetKind === 'object' && (item.objects || []).length > 0,
          name: item.name,
          description: item.description || '',
          startDate: item.startDate || '',
          endDate: item.endDate || '',
          targetKind:item.targetKind || 'person', objects:JSON.parse(JSON.stringify(item.objects || [])), visibility:JSON.parse(JSON.stringify(item.visibility || {mode:'all',assignmentIds:[]}))
        },
        activeTab: 'activities',activityVisiblePeople:((item.visibility || {}).assignmentIds || []).map(id=>visibilityPerson({assignmentId:id,name:extension.unavailableAssignment}))
      });
      revealScoringEditor(this, '#scoring-activity-editor', '#scoring-activity-panel');
      if ((item.visibility || {}).mode === 'specified' || (item.objects || []).some(row => row.sourceType === 'hr.workGroups')) {
        this.loadActivityVisibilityDictionaries();
      }
      if (!((item.visibility || {}).assignmentIds || []).length) return;
      const request=orgSession.beginRequest(this,'activityVisibilitySummary');
      try {
        const result=await this.callCloud('getScoreActivityCandidates',{activityId:item.id});
        if(!orgSession.isRequestCurrent(this,request)||this._activityDraftRevision!==revision||this.data.activityForm.id!==item.id)return;
        if(!result || result.status!=='success' || !Array.isArray(result.assignments)) {
          return appToast.showModal({ content: extension.visibilityLoadFailed, showCancel: false });
        }
        const ids=(this.data.activityForm.visibility || {}).assignmentIds || [];
        const people=ids.map(id=>visibilityPerson(result.assignments.find(row=>row.assignmentId===id)||{assignmentId:id,name:extension.unavailableAssignment}));
        this.setData({activityVisiblePeople:people});
      } catch (error) {
        // 读取失败保留尚未核实的显示及原选择，不改写活动草稿。
        if (!orgSession.isRequestCurrent(this, request) || this._activityDraftRevision !== revision
          || this.data.activityForm.id !== item.id || (error && error.silent)) return;
        appToast.showModal({ content: extension.visibilityLoadFailed, showCancel: false });
      }
    },

    startCreateActivity() {
      if ((this.data.loadingMap || {}).saveActivity) return;
      this.resetActivityForm();
      this.setData({ activeTab: 'activities' });
      revealScoringEditor(this, '#scoring-activity-editor', '#scoring-activity-panel');
    },

    async saveActivity() {
      if (this._pageVisible === false || this.data.activitySourceLoading || (this.data.loadingMap || {}).saveActivity
        || this.data.activitySourcePicker || this.data.activityVisibilityPicker) return;
      if (this._activityPicker) this.setData(this.activityPickerReset());
      const form = this.data.activityForm;
      const targetKind = form.targetKind || 'person';
      const objects = form.objects || [];
      if (targetKind === 'person' && form.id && objects.some(row => row.id || row.objectId)) {
        appToast.showModal({ title: extension.targetKind, content: extension.removeObjectsBeforePerson, showCancel: false });
        return;
      }
      const groups=(form.visibility || {}).conditionGroups || [];
      const emptyIndex=groups.findIndex(group=>!['natureIds','departmentIds','identityCategoryIds','workGroupIds'].some(key=>(group[key] || []).length));
      if((form.visibility || {}).mode==='specified' && emptyIndex>=0){appToast.showModal({title:extension.visibility,content:extension.visibilityGroups.emptyGroupError.replace('{index}',String(emptyIndex+1)),showCancel:false});return;}
      if (!form.name) {
        appToast.showToast({
          title: localeCopy.copy_e394895492,
          icon: 'none'
        });
        return;
      }

      const receipt = { request: orgSession.beginRequest(this, 'activitySave'), id: form.id, revision: this._activityDraftRevision };
      this._activitySave = receipt;
      this.setLoading('saveActivity', true);
      try {
        const { id, name, description, startDate, endDate } = form;
        const payload = { id, name, description, startDate, endDate, targetKind,
          visibility: form.visibility && form.visibility.mode === 'specified' ? form.visibility : {mode:'all',assignmentIds:[],conditionGroups:[]},
          locationPolicy: { enabled: false } };
        // 原人员活动省略名单，由服务端核实是否已有其他人保存的对象。仅主动移除原对象后明确传空。
        if (targetKind === 'object') payload.objects = objects;
        else if (!id || form.hadObjects) payload.objects = [];
        receipt.result = await this.callCloud('saveScoreActivity', payload, { activityReceipt: receipt });
      } catch (error) {
        receipt.failure = error && error.silent ? 'cancelled'
          : error && (error.status === 'forbidden' || error.statusCode === 403) ? 'forbidden' : 'unknown';
      }
      if (this._activitySave !== receipt) return;
      return this.finishActivitySave();
    },

    resumeActivitySave() {
      const receipt = this._activitySave;
      if (!receipt || !this._pageVisible || !this.data.hasPermission || !orgSession.isCurrent(receipt.request.snapshot)) return;
      receipt.request = orgSession.beginRequest(this, 'activitySave');
      return this.finishActivitySave();
    },
    async finishActivitySave() {
      const receipt = this._activitySave;
      if (!receipt || (!receipt.failure && !Object.prototype.hasOwnProperty.call(receipt, 'result')) || this._pageVisible === false
        || !orgSession.isRequestCurrent(this, receipt.request)) return;
      this._activitySave = null;
      this.setLoading('saveActivity', false);
      if (receipt.revision !== this._activityDraftRevision || receipt.id !== this.data.activityForm.id) return;
      const { result } = receipt;
      const visible = !this.data.activeTab || this.data.activeTab === 'activities';
      if (result && result.status === 'success') {
        this.resetActivityForm();
        if (!visible) return;
        await this.loadActivityList();
        if (orgSession.isRequestCurrent(this, receipt.request) && this._pageVisible !== false) {
          appToast.showToast({ title: localeCopy.copy_111cdb08d2, icon: 'success' });
        }
        return;
      }
      if (!visible || receipt.failure === 'cancelled') return;
      if (receipt.failure) return showActionIssue(receipt.failure);
      if (!result || !result.status) return showActionIssue('unknown');
      if (result.status === 'scoring_activity_kind_locked') {
        appToast.showModal({ title: extension.targetKind, content: extension.errors.targetKindLocked, showCancel: false });
        return;
      }
      appToast.showModal({ content: result.message || localeCopy.copy_215e3c57da, showCancel: false });
    },

    setCurrentActivity(e) {
      const { id } = e.currentTarget.dataset;
      if (!id || id === this.data.defaultActivityId) {
        return;
      }

      appToast.showModal({
        title: localeCopy.copy_55a98e5fa5,
        content: localeCopy.copy_02d6607d13,
        success: async (res) => {
          if (!res.confirm) {
            return;
          }

          try {
            const result = await this.callCloud('setCurrentScoreActivity', { id });
            if (result.status !== 'success') {
              appToast.showToast({
                title: result.message || localeCopy.copy_78ad9dc82c,
                icon: 'none'
              });
              return;
            }

            await this.loadActivityList();
            await this.loadRuleList();
            if (this.data.activeTab === 'results') {
              await this.loadScoreResults();
            }
          } catch (error) {
            appToast.showToast({
              title: localeCopy.copy_78ad9dc82c,
              icon: 'none'
            });
          }
        }
      });
    },

    async toggleActivityPause(e) {
      const { id } = e.currentTarget.dataset;
      if (!id) return;

      try {
        const result = await this.callCloud('toggleActivityPause', { id });
        if (result.status !== 'success') {
          appToast.showToast({ title: result.message || localeCopy.copy_0531ed9e78, icon: 'none' });
          return;
        }
        await this.loadActivityList();
        appToast.showToast({ title: result.message || localeCopy.copy_2220286f1c, icon: 'success' });
      } catch (error) {
        appToast.showToast({ title: localeCopy.copy_0531ed9e78, icon: 'none' });
      }
    },

    deleteActivity(e) {
      const { id } = e.currentTarget.dataset;
      appToast.showModal({
        title: localeCopy.copy_8dbc945bf2,
        content: localeCopy.copy_1d38f8a471,
        success: async (res) => {
          if (!res.confirm) {
            return;
          }

          try {
            const result = await this.callCloud('deleteScoreActivity', { id });
            if (result.status !== 'success') {
              appToast.showToast({
                title: result.message || localeCopy.copy_076bb5d383,
                icon: 'none'
              });
              return;
            }

            await this.loadActivityList();
            await this.loadRuleList();
            if (this.data.activeTab === 'results') {
              await this.loadScoreResults();
            }
            appToast.showToast({
              title: localeCopy.copy_2e234dd2db,
              icon: 'success'
            });
          } catch (error) {
            appToast.showToast({
              title: localeCopy.copy_076bb5d383,
              icon: 'none'
            });
          }
        }
      });
    }
  }
});
