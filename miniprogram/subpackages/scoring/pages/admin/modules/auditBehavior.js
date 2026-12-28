const appToast = require('../../../../../utils/appToast');
const showActionIssue = require('../../../../../utils/actionFeedback');
const auditSigningCopy = require('../../../../../locales/zh-CN/auditSigning');
const auditConditionsCopy = require('../../../../../locales/zh-CN/auditConditions');
const authorizationCopy = require('../../../../../locales/zh-CN/authorization');
const natureCopy = require('../../../../../locales/zh-CN/identityNatureRelations');
const commonCopy = require('../../../../../locales/zh-CN/common');
const { buildConditions, buildStarterConditions, savedAuditConditions, conditionNature } = require('../../../../../utils/auditConditionView');
const { inputFile } = require('../../../../../utils/fileIO');
const localeCopy = require('../../../../../locales/zh-CN/generated/subpackages/scoring/pages/admin/modules/auditBehavior');
/**
 * Audit Workflow Behavior — Admin-side audit management
 *
 * Tabs: auditTemplates | auditStamps | auditSubmissions | auditVerification
 */
const utils = require('./adminUtils');
const { formatAuditTime, createResultError } = require('../../../../../utils/api');
const { openAuditFile } = require('../../../../../utils/filePreview');
const {
  verificationCopy,
  presentVerificationResponse,
  buildMatchVerificationParams
} = require('../../../../../utils/auditVerification');
const orgSession = require('../../../../../utils/orgSession');
const eventBus = require('../../../../../utils/eventBus');
const governanceCopy = require('../../../../../locales/zh-CN/adminGovernance');
const stampCopy = require('../../../../../locales/zh-CN/stampAuthorization');
const feedbackCopy = require('../../../../../locales/zh-CN/requestFeedback');
const homeCopy = require('../../../../../locales/zh-CN/home').text;
const { buildImageDataUrl, MAX_IMAGE_BYTES: MAX_STAMP_IMAGE_BYTES } = require('../../../../../utils/imageDataUrl');
const selectionCopy = require('../../../../../locales/zh-CN/scoringExtension');
const responseMessages = require('../../../../../locales/zh-CN/responseMessages');
const workGroupScope = require('../../../../../utils/workGroupScope');
const { roleTags } = require('../../../../../components/personnel-picker/personnelPickerModel');
const { showShortToast, getErrorText } = utils;

function canReadAuditList(data, capability) {
  return data.hasPermission !== false && (!data.authorizationEnforced || (data.actionCapabilities || {})[capability] === true);
}

// 原生文件选择会暂时隐藏工作台。每次选择独立校验当前身份，切换编辑对象或销毁时释放。
function fileSelection(page, key) {
  const owner = {};
  const request = orgSession.beginRequest(owner, 'auditFile');
  page[key] = owner;
  return () => page[key] === owner && orgSession.isRequestCurrent(owner, request);
}

function auditIds(value) {
  return [...new Set(String(value || '').split(',').map(id => id.trim()).filter(Boolean))];
}

function auditGroupOptions(data) {
  const names = new Map((data.departmentList || []).map(item => [String(item.id), item.name]));
  return (data.workGroupList || []).filter(group => group.departmentId && names.has(String(group.departmentId)))
    .map(group => ({
      id: String(group.id), name: group.name, deptId: String(group.departmentId),
      departmentName: names.get(String(group.departmentId))
    }));
}

function auditNatureOptions(data, ids) {
  const ready = !data.authorizationEnforced || data.auditTemplateDirectoryReady;
  const options = ready ? (data.auditNatureList || []).slice() : [];
  const known = new Set(options.map(item => item.id));
  for (const id of ids || []) {
    if (!ready && options.length) break;
    if (!known.has(id)) options.push({ id, name: ready
      ? selectionCopy.visibilityGroups.unavailableOption : auditConditionsCopy.approvalDimensionUnavailable });
  }
  return options;
}

function selectedAuditGroups(data, value) {
  if (data.authorizationEnforced && !data.auditTemplateDirectoryReady) {
    return auditIds(value).slice(0, 1).map(id => ({id, name: auditConditionsCopy.approvalDimensionUnavailable}));
  }
  const options = new Map(auditGroupOptions(data).map(item => [item.id, item]));
  return auditIds(value).map(id => options.get(id) || { id, name: selectionCopy.visibilityGroups.unavailableOption });
}

// 只移除能确定不在新部门范围内的组。旧组缺失或归属未知时，保留到用户主动移除。
function auditDepartmentGroupPatch(data, prefix, ids, scopeChanged = false) {
  const previous = auditIds(data[prefix].specificWorkGroupId);
  const departments = new Set(auditIds(data[prefix].specificDepartmentId));
  if (!scopeChanged && ids.length && departments.size === ids.length && ids.every(id => departments.has(id))) return {};
  const groupsInDirectory = auditGroupOptions(data).map(item => ({ id: item.id, departmentId: item.deptId }));
  const invalid = ids.length ? workGroupScope.conflicts(ids, previous, groupsInDirectory) : groupsInDirectory;
  const kept = workGroupScope.retain(previous, invalid);
  const groups = selectedAuditGroups(data, kept);
  return {
    [prefix + '.selectedGroups']: groups,
    [prefix + '.specificWorkGroupId']: kept.join(','),
    [prefix + '.specificWorkGroupName']: groups.map(group => group.name).join('、')
  };
}

function auditScopePatch(data, prefix, field, scope) {
  const form = data[prefix];
  const patch = { [prefix + '.' + field]: scope };
  // 从全部或相对范围恢复指定部门时，编号可能没变，但期间选取的组可能来自其他部门。
  if (field !== 'departmentScope' || scope !== 'specific' || form.departmentScope === scope
    || (data.authorizationEnforced && !data.auditTemplateDirectoryReady)
    || auditDepartmentIssue(data, { ...form, departmentScope: scope })) return patch;
  return { ...patch, ...auditDepartmentGroupPatch(data, prefix, auditIds(form.specificDepartmentId), true) };
}

// 发起和步骤复用选择器，每次打开只接受这一轮的确认、取消事件。
function expiredAuditPicker(data, event) {
  const dataset = event && event.currentTarget && event.currentTarget.dataset;
  return dataset && dataset.auditOpen != null && Number(dataset.auditOpen) !== data.auditPickerRevision;
}

function closeAuditChildren(data, owner) {
  if (owner && data._auditConditionTarget !== owner) return {};
  if (!data.auditMultiPickerVisible && !data.auditAssignmentPickerVisible) return {};
  return {
    auditPickerRevision: data.auditPickerRevision + 1,
    auditMultiPickerVisible: false, auditMultiPickerItems: [], auditMultiPickerValue: [],
    auditMultiPickerFilters: [], auditMultiPickerDeptTabs: [],
    auditAssignmentPickerVisible: false, auditAssignmentPickerOptions: [],
    auditAssignmentPickerValue: [], auditAssignmentPickerHint: ''
  };
}

function auditDepartmentIssue(data, form) {
  if (form.departmentScope !== 'specific') return '';
  const ids = auditIds(form.specificDepartmentId);
  if (!ids.length) return responseMessages.work_group_department_required;
  const available = new Set((data.departmentList || []).map(item => String(item.id)));
  return ids.every(id => available.has(id)) ? '' : selectionCopy.participantScope.unavailable;
}

function auditGroupIssue(data, form) {
  if (form.conditionType !== 'identity_scope') return '';
  if (form.workGroupScope !== 'specific' && form.departmentScope !== 'specific') return '';
  if (data.authorizationEnforced && !data.auditTemplateDirectoryReady) return feedbackCopy.readFailed;
  if (form.departmentScope === 'specific' && !auditIds(form.specificDepartmentId).length) return localeCopy.copy_4c3b518dca;
  const issue = auditDepartmentIssue(data, form);
  if (issue || form.workGroupScope !== 'specific') return issue;
  const ids = new Set(auditIds(form.specificWorkGroupId));
  if (!ids.size) return localeCopy.copy_4c3b518dca;
  const options = auditGroupOptions(data);
  const selected = options.filter(item => ids.has(item.id));
  if (selected.length !== ids.size) return selectionCopy.participantScope.unavailable;
  if (form.departmentScope !== 'specific') return '';
  const departments = new Set(auditIds(form.specificDepartmentId));
  if (selected.some(item => !departments.has(item.deptId))) return selectionCopy.participantScope.groupMismatch;
  const covered = new Set(selected.map(item => item.deptId));
  const missing = options.find(item => departments.has(item.deptId) && !covered.has(item.deptId));
  return missing ? localeCopy.departmentWorkGroupRequired(missing.departmentName) : '';
}

// 确认与保存共用，避免跳过尚未重新打开的旧条件。只复核目录，提交参数仍按原条件构造。
function auditConditionIssue(page, form, source) {
  const data = page.data;
  const unavailable = selectionCopy.participantScope.unavailable;
  if (form.conditionType === 'person') {
    const people = new Set(auditIds(form.personHrIds));
    const ids = auditIds(form.assignmentIds);
    if (!people.size || !ids.length) return unavailable;
    const options = source || page._auditAssignmentOptions();
    const bound = new Set(ids.map(id => options.get(id)).map(item => item && item.hrId));
    return bound.size === people.size && [...bound].every(id => people.has(id)) ? '' : unavailable;
  }
  if (form.conditionType !== 'identity_scope') return '';
  const issue = auditGroupIssue(data, form);
  if (issue) return issue;
  const natures = form.natureIds;
  if (natures != null && Array.isArray(data.auditNatureList)) {
    const available = new Set(data.auditNatureList.map(item => item.id));
    if (!Array.isArray(natures) || natures.some(id => !available.has(id))) return unavailable;
  }
  if (form.identityScope !== 'specific') return '';
  const ids = auditIds(form.specificIdentityId);
  if (!ids.length) return localeCopy.copy_4c3b518dca;
  const eligible = (data.identityList || []).filter(item => !natures || !natures.length
    || (item.natureIds || []).some(id => natures.includes(id)));
  const available = new Set(eligible.map(item => String(item.id)));
  return ids.every(id => available.has(id)) ? '' : unavailable;
}

function assignmentName(item) {
  return [item.name, item.assignmentLabel].filter(Boolean).join(' · ');
}

function assignmentRows(ids, source) {
  return ids.map(id => {
    const item = source.get(id);
    return item ? { key: id, name: item.name, tags: roleTags(item, item.name, '', selectionCopy.unavailableAssignment) }
      : { key: id, name: selectionCopy.unavailableAssignment, tags: [] };
  });
}

function editorNature(page, form, starter) {
  const data = page.data;
  const original = starter ? data.auditTemplateForm.starterConditions[data.auditStarterConditionEditingIndex]
    : data.auditTemplateStepForm.conditions[data.auditStepConditionEditingIndex];
  const saved = savedAuditConditions(data.auditFlowTemplates, data.auditTemplateForm.id, starter);
  const jobs = form.conditionType === 'person' ? page._auditAssignmentOptions() : null;
  return conditionNature(form, original, saved, jobs, data.auditNatureList, form.submitterNatures, auditConditionsCopy);
}

module.exports = Behavior({
  data: {
    auditSigningCopy,
    auditFeedbackCopy: feedbackCopy,
    auditListDenied: homeCopy && homeCopy.noPermission,
    governanceCopy,
    canDeleteAuditSubmissions: false,
    deletingAuditSubmission: '',
    verificationCopy,
    // ── Audit Flow Templates ──
    auditFlowTemplates: [],
    auditTemplateLoadError: '',
    auditTemplateDirectoryReady: false,
    auditTemplateDirectoryError: '',
    auditTemplateForm: {
      id: '',
      name: '',
      description: '',
      starterType: 'self',
      starterIdentityId: '',
      starterIdentityName: '',
      starterHrId: '',
      starterHrName: '',
      starterConditions: [],   // multi-condition starter OR-ed
      steps: []
    },
    auditTemplateStepForm: {
      name: '',
      conditions: [],          // 指定人员条件同时保存 personHrIds 与 assignmentIds
      actionType: 'sign',
      allowApproverDesignation: false,
      editingIndex: -1
    },
    auditTemplateStepEditorVisible: false,

    // ── Step Condition Editor (sub-editor within step popup) ──
    auditStepConditionEditorVisible: false,
    auditStepConditionForm: {
      conditionType: 'identity_scope',  // 'identity_scope' | 'person'
      // identity scope fields
      departmentScope: 'all', specificDepartmentId: '', specificDepartmentName: '',
      workGroupScope: 'all', specificWorkGroupId: '', specificWorkGroupName: '',
      identityScope: 'all', specificIdentityId: '', specificIdentityName: '',
      // person fields
      personHrIds: '', personHrNames: '', assignmentIds: '', assignmentNames: '', assignmentRows: []
    },
    auditStepConditionEditingIndex: -1, // -1 = new, >=0 = editing existing
    _auditConditionTarget: 'step',       // 'step' | 'starter' — which conditions array is being edited

    // ── Starter Condition Editor ──
    auditStarterConditionEditorVisible: false,
    auditStarterConditionForm: {
      conditionType: 'identity_scope',
      departmentScope: 'all', specificDepartmentId: '', specificDepartmentName: '',
      workGroupScope: 'all', specificWorkGroupId: '', specificWorkGroupName: '',
      identityScope: 'all', specificIdentityId: '', specificIdentityName: '',
      personHrIds: '', personHrNames: '', assignmentIds: '', assignmentNames: '', assignmentRows: []
    },
    auditStarterConditionEditingIndex: -1,

    auditPickerRevision: 0,
    auditAssignmentPickerVisible: false,
    auditAssignmentPickerOptions: [],
    auditAssignmentPickerValue: [],
    auditAssignmentPickerHint: '',
    auditMultiPickerVisible: false,
    auditMultiPickerTarget: '',
    auditMultiPickerTitle: '',
    auditMultiPickerItems: [],
    auditMultiPickerValue: [],
    auditMultiPickerFilters: [],
    auditMultiPickerDeptTabs: [],

    // ── Stamps ──
    stamps: [],
    stampForm: { id: '', name: '', imageData: '' },
    stampFormError: '',
    // 图片预览只用本地临时路径；完整 Data URL 保存在页面属性里，不进 data / setData。
    stampImagePreview: '',
    stampImageReading: false,

    // ── Audit Submissions ──
    auditSubmissions: [],
    auditSubmissionFilters: { status: '' },
    auditSubmissionDetail: null,
    auditSubmissionDetailVisible: false,

    // ── Verification ──
    verificationPermissions: [],
    verificationGrantHrId: '',
    verificationGrantHrName: '',
    verificationResult: null,
    verificationMode: 'number',    // 'number' | 'file'
    verificationInputNumber: '',
    verificationInputId: '',
    verificationFileName: '',
    verificationFilePath: '',
    verificationFileReading: false,
    verificationFileSize: 0,

    // ── Personnel Picker (unified, single-select) ──
    auditPersonnelPickerVisible: false,
    auditPersonnelPickerOptions: [],
    auditPersonnelPickerValue: [],
    auditPersonnelPickerTarget: '',
    auditPersonnelPickerLabel: '',
    auditPersonnelPickerSelectedId: '',

    // ── Template step expand/collapse ──
    auditExpandedTemplateId: '',
  },

  methods: {
    // 保留编辑值与原顺序，所有名称均从当次目录取得。
    _auditConditionDisplay(form) {
      const resolved = this._auditResolveCondition(form);
      const pending = this.data.authorizationEnforced && !this.data.auditTemplateDirectoryReady;
      const display = name => pending && name ? auditConditionsCopy.approvalDimensionUnavailable : name || '';
      return {
        specificDepartmentName: display(resolved._deptName),
        specificIdentityName: display(resolved._identName),
        specificWorkGroupName: resolved._wgName || '',
        selectedGroups: selectedAuditGroups(this.data, form.specificWorkGroupId),
        assignmentRows: this._auditAssignmentRows(form.assignmentIds),
        assignmentNames: resolved.assignmentNames || '',
        personHrNames: resolved.personHrNames || '',
        natureOptions: auditNatureOptions(this.data, form.natureIds)
      };
    },

    _refreshAuditDirectoryViews() {
      const data = this.data;
      const patch = {};
      const resolve = cond => this._auditResolveCondition(cond);
      if (data.auditFlowTemplates.length) patch.auditFlowTemplates = this.presentAuditFlowTemplates(data.auditFlowTemplates);
      const form = data.auditTemplateForm;
      if (form.starterConditions.length) patch['auditTemplateForm.starterConditions'] = form.starterConditions.map(resolve);
      if (form.steps.length) patch['auditTemplateForm.steps'] = form.steps.map(step => ({
        ...step, conditions: step.conditions.map(resolve)
      }));
      if (data.auditTemplateStepEditorVisible) {
        patch['auditTemplateStepForm.conditions'] = data.auditTemplateStepForm.conditions.map(resolve);
      }
      for (const owner of ['Step', 'Starter']) {
        const prefix = 'audit' + owner + 'Condition';
        if (!data[prefix + 'EditorVisible']) continue;
        const current = data[prefix + 'Form'];
        patch[prefix + 'Form'] = { ...current, ...this._auditConditionDisplay(current) };
      }
      if (Object.keys(patch).length) this.setData(patch);
    },

    async toggleAuditNature(e) {
      if (this.data.authorizationEnforced && !this.data.auditTemplateDirectoryReady) return showActionIssue('unavailable');
      const prefix = e.currentTarget.dataset.target === 'starter' ? 'auditStarterConditionForm' : 'auditStepConditionForm';
      const form = this.data[prefix], id = e.currentTarget.dataset.id, current = form.natureIds || [];
      if (form.conditionType === 'submitter') {
        if (!form.chooseSubmitterNature || !(this.data.auditNatureList || []).some(item => item.id === id)) return;
        const values = form.submitterNatures || [];
        const ids = values.includes(id) ? values.filter(value => value !== id) : values.concat(id);
        this.setData({ [prefix + '.submitterNatures']: ids,
          [prefix + '.submitterSelection']: ids.reduce((map, key) => { map[key] = true; return map; }, {}) });
        return;
      }
      const next = current.includes(id) ? current.filter(value => value !== id) : current.concat(id);
      const selected = String(form.specificIdentityId || '').split(',').filter(Boolean);
      const invalid = (this.data.identityList || []).filter(item => selected.includes(item.id) && !(item.natureIds || []).some(value => next.includes(value)));
      if(invalid.length){const answer=await new Promise(resolve=>appToast.showModal({title:natureCopy.incompatibleSelectionTitle,content:[natureCopy.incompatibleSelectionHelp].concat(invalid.map(item=>item.name)).join('\n'),confirmText:natureCopy.clearIncompatibleSelection,cancelText:commonCopy.actions.cancel,success:result=>resolve(result.confirm),fail:()=>resolve(false)}));if(!answer||this.data[prefix]!==form)return;}
      const kept=selected.filter(value=>!invalid.some(item=>item.id===value));
      this.setData({[prefix+'.natureOptions']:auditNatureOptions(this.data,next),[prefix+'.natureIds']:next,[prefix+'.natureSelection']:next.reduce((result,value)=>{result[value]=true;return result;},{}),[prefix+'.specificIdentityId']:kept.join(','),[prefix+'.specificIdentityName']:kept.map(value=>this._auditIdentityName(value)).join('、')});
    },
    async _confirmAuditNature(form) {
      if(!(form.natureIds||[]).length){appToast.showModal({title:natureCopy.nature,content:natureCopy.selectNatureRequired,showCancel:false});return false;}
      if(!form.legacyNature)return true;
      const names=(this.data.auditNatureList||[]).filter(item=>form.natureIds.includes(item.id)).map(item=>item.name);
      return new Promise(resolve=>appToast.showModal({title:natureCopy.legacyScopeChangeTitle,content:natureCopy.legacyScopeChangeHelp(names),confirmText:natureCopy.confirmScopeChange,success:result=>resolve(result.confirm),fail:()=>resolve(false)}));
    },
    async loadAuditEditorData(event) {
      if (this.data.loadingMap.auditTemplateDirectory) return;
      if (!this.data.authorizationEnforced || !this.data.actionCapabilities['audit.templateCandidates.read']) {
        if (event) showActionIssue('forbidden');
        return;
      }
      const request = orgSession.beginRequest(this, 'auditTemplateDirectory');
      this.setLoading('auditTemplateDirectory', true);
      if (this.data.auditMultiPickerVisible) this.closeAuditMultiPicker();
      if (this.data.auditAssignmentPickerVisible) this.closeAuditAssignmentPicker();
      this.setData({ auditTemplateDirectoryReady: false, auditTemplateDirectoryError: '' });
      this._refreshAuditDirectoryViews();
      try {
        const result = await this.callCloud('getAuditTemplateEditorData', {});
        if (!orgSession.isRequestCurrent(this, request)) return;
        if (result.status !== 'success' || !result.data) throw createResultError(result, feedbackCopy.readFailed);
        this._hrList = result.data.people || [];
        this.setData({ departmentList: result.data.departments || [], identityList: result.data.identities || [],
          workGroupList: result.data.workGroups || [], auditNatureList: result.data.natures || [],
          auditTemplateDirectoryReady: true }, () => {
          if (orgSession.isRequestCurrent(this, request)) this._refreshAuditDirectoryViews();
        });
      } catch (error) {
        if (orgSession.isRequestCurrent(this, request) && !(error && error.silent)) {
          const message = getErrorText(error, feedbackCopy.readFailed);
          this.setData({ auditTemplateDirectoryError: message });
          showShortToast(message);
        }
      } finally {
        if (orgSession.isRequestCurrent(this, request)) this.setLoading('auditTemplateDirectory', false);
      }
    },
    // ═══════════════════════════════════════════════════════
    // Shared helpers
    // ═══════════════════════════════════════════════════════

    /** Derive display name from identityList by id — NEVER returns raw ID */
    _auditIdentityName(id) {
      if (!id) return '';
      const found = (this.data.identityList || []).find(function (item) {
        return String(item.id) === String(id);
      });
      return found ? found.name : '';
    },

    /** Derive display name from hrList by id — NEVER returns raw ID */
    _auditHrName(id) {
      if (!id) return '';
      const found = (this._hrList || []).find(function (item) {
        return String(item.id) === String(id);
      });
      return found ? found.name : '';
    },

    /** 指定人员条件按具体在职岗位选择，禁止退化为人员级授权。 */
    _auditAssignmentRows(value) {
      const ids = auditIds(value);
      if (!ids.length) return [];
      const restricted = this.data.authorizationEnforced && !this.data.auditTemplateDirectoryReady;
      return assignmentRows(ids, restricted ? new Map() : this._auditAssignmentOptions());
    },

    _auditAssignmentOptions() {
      const options = new Map();
      for (const person of this._hrList || []) {
        const hrId = String(person.id || '').trim();
        if (!hrId) continue;
        for (const job of person.assignments || []) {
          const assignmentId = String(job.assignmentId || '').trim();
          if (!assignmentId) continue;
          options.set(assignmentId, {
            hrId, assignmentId, name: person.name || '',
            assignmentLabel: job.assignmentLabel || '', assignmentNature: job.assignmentNature || '',
            assignmentNatureLabel: job.assignmentNatureName || job.assignmentNatureLabel || '',
            departmentId: job.departmentId || '', workGroupId: job.workGroupId || '',
            departmentName: job.department || job.departmentName || '',
            workGroupName: job.workGroup || job.workGroupName || '',
            identityCategoryName: job.identity || job.identityCategoryName || ''
          });
        }
      }
      return options;
    },

    /** Derive display name from departmentList by id — NEVER returns raw ID */
    _auditDeptName(id) {
      if (!id) return '';
      const found = (this.data.departmentList || []).find(function (item) {
        return String(item.id) === String(id);
      });
      return found ? found.name : '';
    },

    /** Derive display name from workGroupList by id — NEVER returns raw ID */
    _auditWgName(id) {
      if (!id) return '';
      const found = (this.data.workGroupList || []).find(function (item) {
        return String(item.id) === String(id);
      });
      return found ? found.name : '';
    },

    // ═══════════════════════════════════════════════════════
    // Audit Flow Templates
    // ═══════════════════════════════════════════════════════

    presentAuditFlowTemplates(templates) {
      return templates.map(template => Object.assign({}, template, {
        steps: (template.steps || []).map(step => Object.assign({}, step, {
          _approverIdentityName: this._auditIdentityName(step.approverIdentityId),
          _approverHrName: this._auditHrName(step.approverHrId),
          _resolvedConditions: (step.conditions || []).map(condition => this._auditResolveCondition(condition)),
          _conditionSummary: this._auditConditionSummary(step.conditions && step.conditions[0])
        }))
      }));
    },

    async loadAuditFlowTemplates(savedTitle) {
      const request = orgSession.beginRequest(this, 'auditFlowTemplates');
      if (!canReadAuditList(this.data, 'audit.templates.read')) {
        if (typeof savedTitle === 'string') showShortToast(savedTitle, 'success');
        return;
      }
      this.setLoading('auditTemplates', true);
      try {
        const res = await this.callCloud('listAuditFlowTemplates', {});
        if (!orgSession.isRequestCurrent(this, request) || !canReadAuditList(this.data, 'audit.templates.read')) return;
        if (res.status !== 'success' || !Array.isArray(res.templates)) throw createResultError(res, feedbackCopy.readFailed);
        this.setData({ auditFlowTemplates: this.presentAuditFlowTemplates(res.templates), auditTemplateLoadError: '' });
      } catch (error) {
        if (!orgSession.isRequestCurrent(this, request) || !canReadAuditList(this.data, 'audit.templates.read') || (error && error.silent)) return;
        const message = getErrorText(error, feedbackCopy.readFailed);
        const denied = error && (error.statusCode === 403 || error.status === 'forbidden' || error.status === 'no_permission');
        if (denied && this.data.auditTemplateForm.id) this.startCreateAuditTemplate();
        this.setData({ auditTemplateLoadError: message, ...(denied ? { auditFlowTemplates: [] } : {}) });
        if (typeof savedTitle === 'string') appToast.showModal({ title: savedTitle, content: message, showCancel: false });
        else showShortToast(message);
      } finally {
        if (orgSession.isRequestCurrent(this, request)) this.setLoading('auditTemplates', false);
      }
    },

    onAuditTemplateFieldInput(e) {
      const field = e.currentTarget.dataset.field;
      const value = e.detail.value;
      this.setData({ ['auditTemplateForm.' + field]: value });
    },

    onAuditTemplateStepField(e) {
      const field = e.currentTarget.dataset.field;
      const value = e.detail.value;
      this.setData({ ['auditTemplateStepForm.' + field]: value });
    },

    startCreateAuditTemplate() {
      this.setData({
        auditTemplateForm: {
          id: '', name: '', description: '',
          starterType: 'conditions',
          starterIdentityId: '', starterIdentityName: '',
          starterHrId: '', starterHrName: '',
          starterConditions: [],
          steps: []
        },
        auditTemplateStepForm: {
          name: '',
          conditions: [],
          actionType: 'sign',
          allowApproverDesignation: false,
          editingIndex: -1
        },
        auditTemplateStepEditorVisible: false,
        auditStepConditionEditorVisible: false,
        auditStarterConditionEditorVisible: false,
        ...closeAuditChildren(this.data)
      });
    },

    editAuditTemplate(e) {
      if (this.data.authorizationEnforced && !this.data.auditTemplateDirectoryReady) return showActionIssue('unavailable');
      const id = e.currentTarget.dataset.id;
      const template = this.data.auditFlowTemplates.find(function (t) { return t.id === id; });
      if (!template) return showActionIssue('changed');
      let that = this;
      // Resolve starter conditions
      let starterConds = (template.starterConditions || []).map(function(c) { return that._auditResolveCondition(c); });
      this.setData({
        auditTemplateForm: {
          id: template.id,
          name: template.name,
          description: template.description,
          starterType: template.starterType || 'conditions',
          starterIdentityId: template.starterIdentityId || '',
          starterIdentityName: this._auditIdentityName(template.starterIdentityId),
          starterHrId: template.starterHrId || '',
          starterHrName: this._auditHrName(template.starterHrId),
          starterConditions: starterConds,
          steps: (template.steps || []).map(function(s) {
            return {
              name: s.name || '',
              conditions: (s.conditions || []).map(function(c) { return that._auditResolveCondition(c); }),
              actionType: s.actionType || 'sign',
              allowApproverDesignation: s.allowApproverDesignation === true
            };
          })
        },
        auditTemplateStepEditorVisible: false,
        auditStepConditionEditorVisible: false,
        auditStarterConditionEditorVisible: false,
        ...closeAuditChildren(this.data)
      });
    },

    // Starter type picker
    onStarterTypeChange(e) {
      this.setData({ 'auditTemplateForm.starterType': ['self', 'identity', 'specific_person'][e.detail.value] || 'self' });
    },

    // ═══════════════════════════════════════════════
    // Step editor (condition-based)
    // ═══════════════════════════════════════════════

    openAuditTemplateStepEditor(e) {
      const index = e && e.currentTarget ? parseInt(e.currentTarget.dataset.index) : -1;
      if (index >= 0 && this.data.auditTemplateForm.steps[index]) {
        const step = this.data.auditTemplateForm.steps[index];
        this.setData({
          auditTemplateStepForm: {
            name: step.name || '',
            conditions: (step.conditions || []).map(function(c) { return Object.assign({}, c); }),
            actionType: step.actionType || 'sign',
            allowApproverDesignation: step.allowApproverDesignation === true,
            editingIndex: index
          },
          auditTemplateStepEditorVisible: true,
          auditStepConditionEditorVisible: false
        });
      } else {
        this.setData({
          auditTemplateStepForm: {
            name: '',
            conditions: [],
            actionType: 'sign',
            allowApproverDesignation: false,
            editingIndex: -1
          },
          auditTemplateStepEditorVisible: true,
          auditStepConditionEditorVisible: false
        });
      }
    },

    closeAuditTemplateStepEditor() {
      this.setData({
        auditTemplateStepEditorVisible: false, auditStepConditionEditorVisible: false,
        ...closeAuditChildren(this.data, 'step')
      });
    },

    onStepActionTypeChange(e) {
      this.setData({ 'auditTemplateStepForm.actionType': ['pass', 'sign', 'estamp', 'both', 'either'][e.detail.value] || 'sign' });
    },

    onStepApproverDesignationChange(e) {
      this.setData({
        'auditTemplateStepForm.allowApproverDesignation': e.currentTarget.dataset.enabled === true
          || e.currentTarget.dataset.enabled === 'true'
      });
    },

    confirmAuditTemplateStep() {
      if (this.data.auditStepConditionEditorVisible) return;
      const step = this.data.auditTemplateStepForm;
      const stepName = (step.name || '').trim();
      if (!stepName) {
        showShortToast(localeCopy.copy_1376e7cf03);
        return;
      }
      if (!step.conditions || !step.conditions.length) {
        showShortToast(localeCopy.copy_b07e47ba3f);
        return;
      }

      const steps = [...this.data.auditTemplateForm.steps];
      const newStep = {
        name: stepName,
        conditions: step.conditions.map(function(c) { return Object.assign({}, c); }),
        actionType: step.actionType || 'sign',
        allowApproverDesignation: step.allowApproverDesignation === true
      };

      if (step.editingIndex >= 0) {
        steps[step.editingIndex] = newStep;
      } else {
        steps.push(newStep);
      }

      this.setData({
        'auditTemplateForm.steps': steps,
        auditTemplateStepEditorVisible: false
      });
    },

    removeAuditTemplateStep(e) {
      const index = parseInt(e.currentTarget.dataset.index);
      const steps = [...this.data.auditTemplateForm.steps];
      steps.splice(index, 1);
      this.setData({ 'auditTemplateForm.steps': steps });
    },

    // ── Step Condition Editor ──

    openStepConditionEditor(e) {
      const index = e && e.currentTarget ? parseInt(e.currentTarget.dataset.index) : -1;
      if (index >= 0 && this.data.auditTemplateStepForm.conditions[index]) {
        const cond = this.data.auditTemplateStepForm.conditions[index];
        const chosen = cond.conditionType === 'submitter' && cond._draftNature ? cond.natureIds : [];
        const chooseSubmitterNature = cond.conditionType === 'submitter' && conditionNature(cond, cond,
          savedAuditConditions(this.data.auditFlowTemplates, this.data.auditTemplateForm.id, false),
          null, this.data.auditNatureList, chosen, auditConditionsCopy).choose;
        this.setData({
          auditStepConditionForm: {
            chooseSubmitterNature: !!chooseSubmitterNature, submitterNatures: chosen,
            submitterSelection: chosen.reduce((map, key) => { map[key] = true; return map; }, {}),
            natureIds: cond.natureIds, natureSelection: (cond.natureIds || []).reduce((result,id)=>{result[id]=true;return result;},{}), legacyNature: cond.natureIds == null,
            conditionType: cond.conditionType || 'identity_scope',
            departmentScope: cond.departmentScope || 'all',
            specificDepartmentId: cond.specificDepartmentId || '',
            workGroupScope: cond.workGroupScope || 'all',
            specificWorkGroupId: cond.specificWorkGroupId || '',
            identityScope: cond.identityScope || 'all',
            specificIdentityId: cond.specificIdentityId || '',
            personHrIds: cond.personHrIds || '',
            assignmentIds: cond.assignmentIds || '',
            ...this._auditConditionDisplay(cond)
          },
          auditStepConditionEditingIndex: index,
          auditStepConditionEditorVisible: true,
          _auditConditionTarget: 'step'
        });
      } else {
        this.setData({
          auditStepConditionForm: {
            natureIds: [], natureSelection: {}, natureOptions: auditNatureOptions(this.data, []), legacyNature: false,
            conditionType: 'identity_scope',
            departmentScope: 'all', specificDepartmentId: '', specificDepartmentName: '',
            workGroupScope: 'all', specificWorkGroupId: '', specificWorkGroupName: '',
            identityScope: 'all', specificIdentityId: '', specificIdentityName: '',
            personHrIds: '', personHrNames: '', assignmentIds: '', assignmentNames: '', assignmentRows: []
          },
          auditStepConditionEditingIndex: -1,
          auditStepConditionEditorVisible: true,
          _auditConditionTarget: 'step'
        });
      }
    },

    closeStepConditionEditor() {
      this.setData({ auditStepConditionEditorVisible: false, ...closeAuditChildren(this.data, 'step') });
    },

    onConditionTypeChange(e) {
      const conditionType = ['identity_scope', 'person', 'submitter'][e.detail.value] || 'identity_scope';
      const choose = conditionType === 'submitter'
        && editorNature(this, { ...this.data.auditStepConditionForm, conditionType }, false).choose;
      this.setData({ 'auditStepConditionForm.conditionType': conditionType,
        'auditStepConditionForm.chooseSubmitterNature': !!choose });
    },

    onConditionScopeChange(e) {
      let field = e.currentTarget.dataset.field;
      let scopes = ['all', 'specific', 'own'];
      let scopeLabels = [localeCopy.copy_31d4595959, localeCopy.copy_2aad29e5cf, localeCopy.copy_4b405169cb];
      let idx = parseInt(e.detail.value);
      this.setData(auditScopePatch(this.data, 'auditStepConditionForm', field, scopes[idx] || 'all'));
    },

    async confirmStepCondition() {
      let cond = this.data.auditStepConditionForm;
      if (this.data.authorizationEnforced && !this.data.auditTemplateDirectoryReady) return showActionIssue('unavailable');
      const issue = auditConditionIssue(this, cond);
      if (issue) return showShortToast(issue);
      if (cond.conditionType === 'identity_scope') {
        if (!await this._confirmAuditNature(cond)) return;
        if (!this.data.auditStepConditionEditorVisible || this.data.auditStepConditionForm !== cond) return;
      }
      const resolved = editorNature(this, cond, false);
      if (resolved.missing) return showShortToast(this.data.auditTemplateLoadError || feedbackCopy.resourceUnavailable);
      if (resolved.error) return showShortToast(resolved.error);
      if (resolved.choose && !resolved.natureIds) return showShortToast(natureCopy.selectNatureRequired);
      let newCond = { conditionType: cond.conditionType, natureIds: resolved.natureIds };
      if (resolved.choose || resolved.derived) newCond._draftNature = true;

      if (cond.conditionType === 'person') {
        if (!cond.personHrIds || !cond.assignmentIds) {
          showShortToast(localeCopy.copy_e5d78a79f7);
          return;
        }
        newCond.personHrIds = cond.personHrIds;
        newCond.assignmentIds = cond.assignmentIds;
      } else if (cond.conditionType === 'identity_scope') {
        // identity_scope — always resolve names from master lists, handling comma-separated IDs
        newCond.departmentScope = cond.departmentScope;
        newCond.specificDepartmentId = cond.departmentScope === 'specific' ? cond.specificDepartmentId : '';
        if (newCond.specificDepartmentId) {
          let deptIds = newCond.specificDepartmentId.split(',').map(function(s) { return s.trim(); }).filter(Boolean);
          newCond._deptNames = deptIds.map(function(did) { return this._auditDeptName(did); }.bind(this)).filter(Boolean);
          newCond._deptName = newCond._deptNames.join('、');
        } else { newCond._deptNames = []; newCond._deptName = ''; }
        newCond.workGroupScope = cond.workGroupScope;
        newCond.specificWorkGroupId = cond.workGroupScope === 'specific' ? cond.specificWorkGroupId : '';
        if (newCond.specificWorkGroupId) {
          let wgIds = newCond.specificWorkGroupId.split(',').map(function(s) { return s.trim(); }).filter(Boolean);
          newCond._wgNames = wgIds.map(function(wid) { return this._auditWgName(wid); }.bind(this)).filter(Boolean);
          newCond._wgName = newCond._wgNames.join('、');
        } else { newCond._wgNames = []; newCond._wgName = ''; }
        newCond.identityScope = cond.identityScope;
        newCond.specificIdentityId = cond.identityScope === 'specific' ? cond.specificIdentityId : '';
        if (newCond.specificIdentityId) {
          let identIds = newCond.specificIdentityId.split(',').map(function(s) { return s.trim(); }).filter(Boolean);
          newCond._identNames = identIds.map(function(iid) { return this._auditIdentityName(iid); }.bind(this)).filter(Boolean);
          newCond._identName = newCond._identNames.join('、');
        } else { newCond._identNames = []; newCond._identName = ''; }
      }
      // Pre-compute display summary
      newCond = this._auditResolveCondition(newCond);
      newCond._summary = newCond._approvalView.summary;

      let conditions = [...this.data.auditTemplateStepForm.conditions];
      if (this.data.auditStepConditionEditingIndex >= 0) {
        conditions[this.data.auditStepConditionEditingIndex] = newCond;
      } else {
        conditions.push(newCond);
      }

      this.setData({
        'auditTemplateStepForm.conditions': conditions,
        auditStepConditionEditorVisible: false
      });
    },

    removeStepCondition(e) {
      let index = parseInt(e.currentTarget.dataset.index);
      let conditions = [...this.data.auditTemplateStepForm.conditions];
      conditions.splice(index, 1);
      this.setData({ 'auditTemplateStepForm.conditions': conditions });
    },

    // ── Build a human-readable summary for a single condition ──
    _auditConditionSummary(c) {
      if (!c) return auditConditionsCopy.approverRangeUnavailable;
      return this._auditResolveCondition(c)._approvalView.summary;
    },

    /**
     * Resolve ALL names in a condition from master lists into _d* fields.
     * Handles comma-separated IDs (multi-select).
     * Returns a new object suitable for WXML bubble rendering.
     */
    _auditResolveCondition(c) {
      let r = Object.assign({}, c);
      const ready = !this.data.authorizationEnforced || this.data.auditTemplateDirectoryReady;
      const unknown = auditConditionsCopy.approvalDimensionUnavailable;
      let missingDimension = false;
      const dimensionNames = (value, lookup) => auditIds(value).map(id => {
        const name = ready && lookup(id);
        if (name) return name;
        missingDimension = true;
        return ready ? selectionCopy.visibilityGroups.unavailableOption : unknown;
      });
      if (c.conditionType === 'person') {
        const available = ready ? this._auditAssignmentOptions() : new Map();
        const ids = auditIds(c.assignmentIds);
        // 有效岗位用于检查条件，展示时还需按原顺序保留无法确认的岗位。
        const names = ids.map(id => available.has(id) ? assignmentName(available.get(id)) : '');
        r._assignmentNames = names.filter(Boolean);
        r._personNames = names.map(name => name || selectionCopy.unavailableAssignment);
        if (!ids.length && auditIds(c.personHrIds).length) r._personNames.push(unknown);
        r.assignmentNames = r._personNames.join('、');
        r.personHrNames = r.assignmentNames;
      } else {
        r._deptNames = c.departmentScope === 'specific'
          ? dimensionNames(c.specificDepartmentId, id => this._auditDeptName(id)) : [];
        r._deptName = r._deptNames.join('、');
        r._natureLabels = [];
        if (r.natureIds != null) {
          const natures = new Map((this.data.auditNatureList || []).map(item => [item.id, item.name]));
          const ids = Array.isArray(r.natureIds) ? r.natureIds : [];
          missingDimension = missingDimension || !ready || !ids.length || ids.some(id => !natures.get(id));
          r._natureLabels = ids.length ? ids.map(id => ready && natures.get(id) || unknown) : [unknown];
        }
        // 展开预览与编辑列表按编号逐项显示。缺失项不能沿用旧名称，也不能被同名组替代。
        r._groupRows = [];
        r._wgNames = [];
        if (c.workGroupScope === 'specific' && c.specificWorkGroupId) {
          const groups = new Map((this.data.workGroupList || []).map(item => [String(item.id), item]));
          r._groupRows = auditIds(c.specificWorkGroupId).map(id => {
            const group = ready && groups.get(id);
            if (!group) return { name: ready ? selectionCopy.visibilityGroups.unavailableOption : unknown, departmentName: '' };
            if (group.name) r._wgNames.push(group.name);
            return {
              name: group.name || unknown,
              departmentName: this._auditDeptName(group.departmentId) || group.departmentName
                || authorizationCopy.dimensionLabel(authorizationCopy.fieldLabels.departmentId, authorizationCopy.permissionUnavailable)
            };
          });
        }
        r._wgName = r._wgNames.join('、');
        r._identNames = c.identityScope === 'specific'
          ? dimensionNames(c.specificIdentityId, id => this._auditIdentityName(id)) : [];
        r._identName = r._identNames.join('、');
      }
      const countIds = value => String(value || '').split(',').map(value => value.trim()).filter(Boolean).length;
      const fact = { conditionType: r.conditionType, personKind: r.assignmentIds ? 'assignment' : 'person', personNames: r._assignmentNames || [],
        natureIds: r.natureIds, natureNames: r._natureLabels || [],
        departmentScope: r.departmentScope, departmentNames: r._deptNames || [],
        identityScope: r.identityScope, identityNames: r._identNames || [],
        workGroupScope: r.workGroupScope, workGroupNames: r._wgNames || [] };
      fact.unresolved = r.conditionType === 'person' ? !countIds(r.assignmentIds) || fact.personNames.length !== countIds(r.assignmentIds)
        : [['department','specificDepartmentId'],['identity','specificIdentityId'],['workGroup','specificWorkGroupId']].some(([key,idKey]) =>
          r[key+'Scope'] === 'specific' && (!countIds(r[idKey]) || fact[key+'Names'].length !== countIds(r[idKey])));
      if (r.conditionType === 'identity_scope') {
        // 目录不可用时，每个完全无法解析的条件只提示一次，保留能确认的相对范围。
        const scopes = [r.departmentScope, r.workGroupScope, r.identityScope];
        r._directoryUnavailable = !ready && !scopes.includes('own')
          && (scopes.includes('specific') || r.natureIds != null);
        if (missingDimension) fact.unresolved = true;
        // 纯文本条件组件中的同名组也须标明所属部门，缺失项保留前面的不完整提示。
        fact.workGroupNames = r._groupRows.map(group => group.departmentName
          ? group.name + '（' + group.departmentName + '）' : group.name);
      }
      r._fact = fact;
      r._approvalView = buildConditions({conditionFacts:[fact]},auditConditionsCopy);
      r._starterView = buildStarterConditions({conditionFacts:[fact]},auditConditionsCopy,true);
      return r;
    },

    openStepConditionPicker(e) {
      this._openAuditConditionPicker(e, 'step');
    },

    openStarterConditionPicker(e) {
      this._openAuditConditionPicker(e, 'starter');
    },

    _openAuditConditionPicker(e, owner) {
      if (this.data.authorizationEnforced && !this.data.auditTemplateDirectoryReady) return showActionIssue('unavailable');
      const { target, title } = e.currentTarget.dataset;
      const form = owner === 'starter' ? this.data.auditStarterConditionForm : this.data.auditStepConditionForm;
      if (target === 'personHrIds') {
        const source = this._auditAssignmentOptions();
        const selected = auditIds(form.assignmentIds);
        const unavailable = selected.filter(id => !source.has(id));
        const options = [...source.values()];
        for (const id of unavailable) {
          options.push({ assignmentId: id, name: selectionCopy.unavailableAssignment });
        }
        this.setData({
          auditPickerRevision: this.data.auditPickerRevision + 1,
          _auditConditionTarget: owner,
          auditAssignmentPickerOptions: options,
          auditAssignmentPickerValue: selected,
          auditAssignmentPickerHint: unavailable.length || (!selected.length && form.personHrIds)
            ? selectionCopy.unavailableAssignmentHelp : '',
          auditAssignmentPickerVisible: true
        });
        return;
      }

      let items;
      const filters = [];
      if (target === 'specificDepartmentId') {
        items = this.data.departmentList || [];
      } else if (target === 'specificIdentityId') {
        const natures = new Set(form.natureIds || []);
        if (!natures.size) return showShortToast(natureCopy.selectNatureRequired);
        items = (this.data.identityList || []).filter(item => (item.natureIds || []).some(id => natures.has(id)));
      } else if (target === 'specificWorkGroupId') {
        const issue = auditDepartmentIssue(this.data, form);
        if (issue) return showShortToast(issue);
        const departments = form.departmentScope === 'specific' ? auditIds(form.specificDepartmentId) : [];
        const allowed = new Set(departments);
        items = auditGroupOptions(this.data).filter(item => !allowed.size || allowed.has(item.deptId));
        const labels = new Map();
        if (allowed.size) {
          const names = new Map(this.data.departmentList.map(item => [String(item.id), item.name]));
          for (const id of departments) labels.set(id, names.get(id));
        } else {
          for (const item of items) labels.set(item.deptId, item.departmentName);
        }
        if (labels.size) filters.push({
          key: 'deptId', label: selectionCopy.participantScope.department,
          options: Array.from(labels, ([id, name]) => ({id, name})),
          showCounts: !!allowed.size,
          ...(allowed.size === 1 ? { defaultId: departments[0] } : {})
        });
      } else {
        return showActionIssue('changed');
      }

      const selected = auditIds(form[target]);
      const options = target === 'specificWorkGroupId' ? items : items.map(item => ({
        id: String(item.id), name: item.name, extra: item.extra || item.description || ''
      }));
      const available = new Set(options.map(item => item.id));
      for (const id of selected) {
        if (!available.has(id)) options.push({ id, name: selectionCopy.visibilityGroups.unavailableOption, removeOnly: true });
      }
      this.setData({
        auditPickerRevision: this.data.auditPickerRevision + 1,
        _auditConditionTarget: owner,
        auditMultiPickerTarget: target,
        auditMultiPickerTitle: title || localeCopy.copy_c47f370afa,
        auditMultiPickerItems: options,
        auditMultiPickerValue: selected,
        auditMultiPickerFilters: filters,
        auditMultiPickerDeptTabs: [],
        auditMultiPickerVisible: true
      });
    },

    closeAuditAssignmentPicker(e) {
      if (expiredAuditPicker(this.data, e)) return;
      this.setData(closeAuditChildren(this.data));
    },

    confirmAuditAssignmentPicker(e) {
      if (expiredAuditPicker(this.data, e)) return;
      if (!this.data.auditAssignmentPickerVisible || (this.data.authorizationEnforced && !this.data.auditTemplateDirectoryReady)) return showActionIssue('unavailable');
      if (!e.detail || !Array.isArray(e.detail.keys)) return showActionIssue('changed');
      const ids = [...new Set(e.detail.keys)];
      const source = this._auditAssignmentOptions();
      const selected = ids.map(id => source.get(id));
      if (selected.some(item => !item)) return showShortToast(selectionCopy.participantScope.unavailable);
      const prefix = this.data._auditConditionTarget === 'starter' ? 'auditStarterConditionForm' : 'auditStepConditionForm';
      const names = selected.map(assignmentName).join('、');
      this.setData({
        [prefix + '.assignmentIds']: ids.join(','),
        [prefix + '.personHrIds']: [...new Set(selected.map(item => item.hrId))].join(','),
        [prefix + '.assignmentRows']: assignmentRows(ids, source),
        [prefix + '.assignmentNames']: names,
        [prefix + '.personHrNames']: names,
        ...closeAuditChildren(this.data)
      });
    },

    closeAuditMultiPicker(e) {
      if (expiredAuditPicker(this.data, e)) return;
      this.setData(closeAuditChildren(this.data));
    },

    confirmAuditMultiPicker(e) {
      if (expiredAuditPicker(this.data, e)) return;
      if (!this.data.auditMultiPickerVisible || (this.data.authorizationEnforced && !this.data.auditTemplateDirectoryReady)) return showActionIssue('unavailable');
      const target = this.data.auditMultiPickerTarget;
      if (!e.detail || !Array.isArray(e.detail.ids)) return showActionIssue('changed');
      const selected = new Set(e.detail.ids);
      if (!selected.size && target === 'specificIdentityId') return showShortToast(localeCopy.copy_4c3b518dca);
      const items = new Map(this.data.auditMultiPickerItems.filter(item => !item.removeOnly).map(item => [item.id, item]));
      const ids = [...selected];
      if (ids.some(id => !items.has(id))) return showShortToast(selectionCopy.participantScope.unavailable);
      const prefix = this.data._auditConditionTarget === 'starter' ? 'auditStarterConditionForm' : 'auditStepConditionForm';
      const form = this.data[prefix];
      const groupPatch = {};
      if (target === 'specificWorkGroupId') {
        const issue = ids.length && auditGroupIssue(this.data, { ...form, workGroupScope: 'specific', specificWorkGroupId: ids.join(',') });
        if (issue) return showShortToast(issue);
        groupPatch[prefix + '.selectedGroups'] = ids.map(id => items.get(id));
      } else if (target === 'specificDepartmentId') {
        Object.assign(groupPatch, auditDepartmentGroupPatch(this.data, prefix, ids));
      }
      this.setData({
        [prefix + '.' + target]: ids.join(','),
        ...groupPatch,
        [prefix + '.' + target.replace(/Id(s?)$/, 'Name$1')]: ids.map(id => items.get(id).name).join('、'),
        ...closeAuditChildren(this.data)
      });
    },

    // Clear a field in the condition form (e.g., personHrIds)
    onStepConditionFieldClear(e) {
      let field = e.currentTarget.dataset.field;
      let update = {};
      update['auditStepConditionForm.' + field] = '';
      if (field === 'specificDepartmentId') {
        Object.assign(update, auditDepartmentGroupPatch(this.data, 'auditStepConditionForm', []));
      }
      if (field === 'specificWorkGroupId') update['auditStepConditionForm.selectedGroups'] = [];
      update['auditStepConditionForm.' + field.replace(/Id(s?)$/, 'Name$1')] = '';
      if (field === 'personHrIds') {
        update['auditStepConditionForm.assignmentIds'] = '';
        update['auditStepConditionForm.assignmentNames'] = '';
        update['auditStepConditionForm.assignmentRows'] = [];
      }
      this.setData(update);
    },

    // ── Scope label helpers ──
    _scopeLabel(scope) {
      if (scope === 'all') return localeCopy.copy_31d4595959;
      if (scope === 'own') return localeCopy.copy_4b405169cb;
      if (scope === 'specific') return localeCopy.copy_2aad29e5cf;
      return localeCopy.copy_31d4595959;
    },

    // ═══════════════════════════════════════════════
    // ── Starter Condition Editor ──
    // ═══════════════════════════════════════════════

    openStarterConditionEditor(e) {
      let index = e && e.currentTarget ? parseInt(e.currentTarget.dataset.index) : -1;
      if (index >= 0 && this.data.auditTemplateForm.starterConditions[index]) {
        let c = this.data.auditTemplateForm.starterConditions[index];
        this.setData({
          auditStarterConditionForm: {
            natureIds: c.natureIds, natureSelection: (c.natureIds || []).reduce((result,id)=>{result[id]=true;return result;},{}), legacyNature: c.natureIds == null,
            conditionType: c.conditionType || 'identity_scope',
            departmentScope: c.departmentScope || 'all',
            specificDepartmentId: c.specificDepartmentId || '',
            workGroupScope: c.workGroupScope || 'all',
            specificWorkGroupId: c.specificWorkGroupId || '',
            identityScope: c.identityScope || 'all',
            specificIdentityId: c.specificIdentityId || '',
            personHrIds: c.personHrIds || '',
            assignmentIds: c.assignmentIds || '',
            ...this._auditConditionDisplay(c)
          },
          auditStarterConditionEditingIndex: index,
          auditStarterConditionEditorVisible: true
        });
      } else {
        this.setData({
          auditStarterConditionForm: {
            natureIds: [], natureSelection: {}, natureOptions: auditNatureOptions(this.data, []), legacyNature: false,
            conditionType: 'identity_scope',
            departmentScope: 'all', specificDepartmentId: '', specificDepartmentName: '',
            workGroupScope: 'all', specificWorkGroupId: '', specificWorkGroupName: '',
            identityScope: 'all', specificIdentityId: '', specificIdentityName: '',
            personHrIds: '', personHrNames: '', assignmentIds: '', assignmentNames: '', assignmentRows: []
          },
          auditStarterConditionEditingIndex: -1,
          auditStarterConditionEditorVisible: true
        });
      }
      this.setData({ _auditConditionTarget: 'starter' });
    },

    closeStarterConditionEditor() {
      this.setData({ auditStarterConditionEditorVisible: false, ...closeAuditChildren(this.data, 'starter') });
    },

    onStarterConditionTypeChange(e) {
      this.setData({ 'auditStarterConditionForm.conditionType': ['identity_scope', 'person'][e.detail.value] || 'identity_scope' });
    },

    onStarterConditionScopeChange(e) {
      let field = e.currentTarget.dataset.field;
      let scopes = ['all', 'specific']; // starter has no 'own' — starter IS the submitter
      let idx = parseInt(e.detail.value);
      this.setData(auditScopePatch(this.data, 'auditStarterConditionForm', field, scopes[idx] || 'all'));
    },

    async confirmStarterCondition() {
      let cond = this.data.auditStarterConditionForm;
      if (this.data.authorizationEnforced && !this.data.auditTemplateDirectoryReady) return showActionIssue('unavailable');
      const issue = auditConditionIssue(this, cond);
      if (issue) return showShortToast(issue);
      if (cond.conditionType === 'identity_scope') {
        if (!await this._confirmAuditNature(cond)) return;
        if (!this.data.auditStarterConditionEditorVisible || this.data.auditStarterConditionForm !== cond) return;
      }
      const resolved = editorNature(this, cond, true);
      if (resolved.missing) return showShortToast(this.data.auditTemplateLoadError || feedbackCopy.resourceUnavailable);
      if (resolved.error) return showShortToast(resolved.error);
      let newCond = { conditionType: cond.conditionType, natureIds: resolved.natureIds };
      if (resolved.derived) newCond._draftNature = true;

      if (cond.conditionType === 'person') {
        if (!cond.personHrIds || !cond.assignmentIds) { showShortToast(localeCopy.copy_4c3b518dca); return; }
        newCond.personHrIds = cond.personHrIds;
        newCond.assignmentIds = cond.assignmentIds;
      } else {
        newCond.departmentScope = cond.departmentScope;
        newCond.specificDepartmentId = cond.departmentScope === 'specific' ? cond.specificDepartmentId : '';
        if (newCond.specificDepartmentId) {
          let deptIds = newCond.specificDepartmentId.split(',').map(function(s) { return s.trim(); }).filter(Boolean);
          newCond._deptNames = deptIds.map(function(did) { return this._auditDeptName(did); }.bind(this)).filter(Boolean);
          newCond._deptName = newCond._deptNames.join('、');
        } else { newCond._deptNames = []; newCond._deptName = ''; }
        newCond.workGroupScope = cond.workGroupScope;
        newCond.specificWorkGroupId = cond.workGroupScope === 'specific' ? cond.specificWorkGroupId : '';
        if (newCond.specificWorkGroupId) {
          let wgIds = newCond.specificWorkGroupId.split(',').map(function(s) { return s.trim(); }).filter(Boolean);
          newCond._wgNames = wgIds.map(function(wid) { return this._auditWgName(wid); }.bind(this)).filter(Boolean);
          newCond._wgName = newCond._wgNames.join('、');
        } else { newCond._wgNames = []; newCond._wgName = ''; }
        newCond.identityScope = cond.identityScope;
        newCond.specificIdentityId = cond.identityScope === 'specific' ? cond.specificIdentityId : '';
        if (newCond.specificIdentityId) {
          let identIds = newCond.specificIdentityId.split(',').map(function(s) { return s.trim(); }).filter(Boolean);
          newCond._identNames = identIds.map(function(iid) { return this._auditIdentityName(iid); }.bind(this)).filter(Boolean);
          newCond._identName = newCond._identNames.join('、');
        } else { newCond._identNames = []; newCond._identName = ''; }
      }

      let conditions = [...this.data.auditTemplateForm.starterConditions];
      if (this.data.auditStarterConditionEditingIndex >= 0) {
        conditions[this.data.auditStarterConditionEditingIndex] = this._auditResolveCondition(newCond);
      } else {
        conditions.push(this._auditResolveCondition(newCond));
      }
      this.setData({
        'auditTemplateForm.starterConditions': conditions,
        auditStarterConditionEditorVisible: false
      });
    },

    removeStarterCondition(e) {
      let index = parseInt(e.currentTarget.dataset.index);
      let conditions = [...this.data.auditTemplateForm.starterConditions];
      conditions.splice(index, 1);
      this.setData({ 'auditTemplateForm.starterConditions': conditions });
    },

    // Clear a field in the starter condition form
    onStarterConditionFieldClear(e) {
      let field = e.currentTarget.dataset.field;
      let update = {};
      update['auditStarterConditionForm.' + field] = '';
      if (field === 'specificDepartmentId') {
        Object.assign(update, auditDepartmentGroupPatch(this.data, 'auditStarterConditionForm', []));
      }
      if (field === 'specificWorkGroupId') update['auditStarterConditionForm.selectedGroups'] = [];
      update['auditStarterConditionForm.' + field.replace(/Id(s?)$/, 'Name$1')] = '';
      if (field === 'personHrIds') {
        update['auditStarterConditionForm.assignmentIds'] = '';
        update['auditStarterConditionForm.assignmentNames'] = '';
        update['auditStarterConditionForm.assignmentRows'] = [];
      }
      this.setData(update);
    },

    // Build a human-readable summary for starter conditions
    _auditStarterSummary() {
      let conds = this.data.auditTemplateForm.starterConditions;
      if (!conds || !conds.length) return localeCopy.copy_44ce43b050;
      return buildStarterConditions({conditionFacts:conds.map(c => this._auditResolveCondition(c)._fact)},auditConditionsCopy,true).summary;
    },

    async saveAuditFlowTemplate() {
      if (this.data.authorizationEnforced && !this.data.auditTemplateDirectoryReady) return showActionIssue('unavailable');
      const form = this.data.auditTemplateForm;
      if (!form.name) { showShortToast(localeCopy.copy_cf05c2ba56); return; }
      if (!form.steps.length) { showShortToast(localeCopy.copy_6dc1d42f93); return; }
      // Validate each step has at least one condition
      for (let i = 0; i < form.steps.length; i++) {
        if (!form.steps[i].conditions || !form.steps[i].conditions.length) {
          showShortToast(localeCopy.stepConditionRequired(i + 1));
          return;
        }
      }

      const conditions = (form.starterConditions || []).slice();
      for (const step of form.steps) conditions.push(...step.conditions);
      const source = conditions.some(cond => cond.conditionType === 'person') ? this._auditAssignmentOptions() : null;
      for (const cond of conditions) {
        if (cond.conditionType === 'identity_scope' && Array.isArray(cond.natureIds) && !cond.natureIds.length) {
          return showShortToast(natureCopy.selectNatureRequired);
        }
        const issue = auditConditionIssue(this, cond, source);
        if (issue) return showShortToast(issue);
        if (cond.conditionType === 'person' && (cond.natureIds || []).length) {
          const saved = savedAuditConditions(this.data.auditFlowTemplates, form.id, (form.starterConditions || []).includes(cond));
          const checked = conditionNature(cond, { ...cond, _draftNature: false }, saved, source,
            this.data.auditNatureList, null, auditConditionsCopy);
          if (checked.missing) return showShortToast(this.data.auditTemplateLoadError || feedbackCopy.resourceUnavailable);
          if (checked.error) return showShortToast(checked.error);
        }
      }

      this.setLoading('saveAuditTemplate', true);
      try {
        let stepsToSend = form.steps.map(function(s) {
          return {
            name: s.name || '',
            conditions: s.conditions.map(function(c) {
              let cond = { conditionType: c.conditionType, natureIds: c.natureIds };
              if (c.conditionType === 'submitter') return cond;
              if (c.conditionType === 'person') {
                cond.personHrIds = c.personHrIds;
                cond.assignmentIds = c.assignmentIds;
              } else {
                cond.departmentScope = c.departmentScope || 'all';
                cond.specificDepartmentId = c.specificDepartmentId || '';
                cond.workGroupScope = c.workGroupScope || 'all';
                cond.specificWorkGroupId = c.specificWorkGroupId || '';
                cond.identityScope = c.identityScope || 'all';
                cond.specificIdentityId = c.specificIdentityId || '';
              }
              return cond;
            }),
            actionType: s.actionType || 'sign',
            allowApproverDesignation: s.allowApproverDesignation === true
          };
        });

        let starterCondsToSend = (form.starterConditions || []).map(function(c) {
          let cond = { conditionType: c.conditionType, natureIds: c.natureIds };
          if (c.conditionType === 'person') {
            cond.personHrIds = c.personHrIds;
            cond.assignmentIds = c.assignmentIds;
          } else {
            cond.departmentScope = c.departmentScope || 'all';
            cond.specificDepartmentId = c.specificDepartmentId || '';
            cond.workGroupScope = c.workGroupScope || 'all';
            cond.specificWorkGroupId = c.specificWorkGroupId || '';
            cond.identityScope = c.identityScope || 'all';
            cond.specificIdentityId = c.specificIdentityId || '';
          }
          return cond;
        });

        const res = await this.callCloud('saveAuditFlowTemplate', {
          id: form.id,
          name: form.name,
          description: form.description,
          starterType: form.starterType,
          starterIdentityId: form.starterIdentityId,
          starterHrId: form.starterHrId,
          starterConditions: starterCondsToSend,
          steps: stepsToSend
        });
        if (res.status === 'success') {
          this.startCreateAuditTemplate();
          await this.loadAuditFlowTemplates(form.id ? localeCopy.copy_c0182529aa : localeCopy.copy_e06667ae8f);
        } else {
          showShortToast(res.message || localeCopy.copy_215e3c57da);
        }
      } catch (e) {
        showShortToast(getErrorText(e, localeCopy.copy_215e3c57da));
      } finally {
        this.setLoading('saveAuditTemplate', false);
      }
    },

    async deleteAuditFlowTemplate(e) {
      const id = e.currentTarget.dataset.id;
      const that = this;
      appToast.showModal({
        title: localeCopy.copy_7f31eec657,
        content: localeCopy.copy_e32406217a,
        success: async function (modalRes) {
          if (!modalRes.confirm) return;
          try {
            const res = await that.callCloud('deleteAuditFlowTemplate', { id: id });
            if (res.status === 'success') {
              await that.loadAuditFlowTemplates(localeCopy.copy_efc8493bdc);
            } else {
              showShortToast(res.message || localeCopy.copy_076bb5d383);
            }
          } catch (e) {
            showShortToast(getErrorText(e, localeCopy.copy_076bb5d383));
          }
        }
      });
    },

    // Toggle expand/collapse of a template to show step details
    toggleAuditTemplateExpand(e) {
      let id = e.currentTarget.dataset.id;
      let current = this.data.auditExpandedTemplateId;
      this.setData({ auditExpandedTemplateId: current === id ? '' : id });
    },

    // ═══════════════════════════════════════════════════════
    // Stamps Management
    // ═══════════════════════════════════════════════════════

    async loadStamps(savedTitle) {
      const request = orgSession.beginRequest(this, 'auditStamps');
      if (!canReadAuditList(this.data, 'audit.stamps.read')) return;
      this.setLoading('auditStamps', true);
      try {
        const res = await this.callCloud('listStamps', {});
        if (!orgSession.isRequestCurrent(this, request) || !canReadAuditList(this.data, 'audit.stamps.read')) return;
        if (res.status === 'success' && Array.isArray(res.stamps)) {
          this.setData({ stamps: res.stamps.map(stamp => Object.assign({}, stamp, {
            hasAssignedPeople: Array.isArray(stamp.assignedPeople),
            assignedPeopleRows: (stamp.assignedPeople || []).map(person => ({
              name: person.name, assignmentId: person.assignmentId,
              positionNotice: person.available === false ? [person.assignmentLabel, stampCopy.inactive].filter(Boolean).join(' · ') : '',
              positions: [{ label: person.assignmentLabel }]
            })),
            authorizationText: Array.isArray(stamp.assignedPeople) ? stampCopy.count(stamp.assignedPeople.filter(person => person.available).length) : ''
          })), stampLoadError: '' });
        } else {
          throw createResultError(res, stampCopy.loadingFailed);
        }
      } catch (e) {
        if (!orgSession.isRequestCurrent(this, request) || !canReadAuditList(this.data, 'audit.stamps.read') || (e && e.silent)) return;
        const stampLoadError = getErrorText(e, stampCopy.loadingFailed);
        const denied = e && (e.statusCode === 403 || e.status === 'forbidden' || e.status === 'no_permission');
        if (denied && this.data.stampGrantVisible) this.closeStampGrants();
        if (denied && this.data.stampForm.id) this.startCreateStamp();
        this.setData(denied ? { stamps: [], stampLoadError } : { stampLoadError });
        if (typeof savedTitle === 'string') appToast.showModal({ title: savedTitle, content: stampLoadError, showCancel: false });
      } finally {
        if (orgSession.isRequestCurrent(this, request)) this.setLoading('auditStamps', false);
      }
    },

    startCreateStamp() {
      this._stampFileOwner = null;
      this._stampImageData = '';
      this.setData({ stampImageReading: false, stampForm: { id: '', name: '', imageData: '' }, stampFormError: '', stampImagePreview: '' });
    },

    editStamp(e) {
      const id = e.currentTarget.dataset.id;
      const stamp = this.data.stamps.find(function (s) { return s.id === id; });
      if (!stamp) return;
      this._stampFileOwner = null;
      this._stampImageData = stamp.imageData || '';
      this.setData({ stampImageReading: false, stampForm: { id: stamp.id, name: stamp.name, imageData: '' }, stampFormError: '', stampImagePreview: stamp.imageData || '' });
    },

    onStampFieldInput(e) {
      const field = e.currentTarget.dataset.field;
      this.setData({ ['stampForm.' + field]: e.detail.value });
    },

    chooseStampImage() {
      if (this.data.stampImageReading || (this.data.loadingMap && this.data.loadingMap.saveStamp)) return;
      const current = fileSelection(this, '_stampFileOwner');
      inputFile({ type: 'image',
        count: 1,
        // 印章必须保留 PNG 透明通道：微信压缩会把透明 PNG 重新编码成白底 JPEG，只能用原图。
        sizeType: ['original'],
        sourceType: ['album', 'camera'],
        success: (res) => {
          if (!current()) return;
          const tempFilePath = res.tempFilePaths && res.tempFilePaths[0];
          if (!tempFilePath) return;
          // 平台给出文件大小时先拦截，避免把超大图片整体读成 base64。
          const picked = res.tempFiles && res.tempFiles[0];
          const pickedSize = picked ? Number(picked.size) : 0;
          if (pickedSize > MAX_STAMP_IMAGE_BYTES) {
            this.showStampImageError('too_large');
            return;
          }
          this.setData({ stampImageReading: true, stampFormError: '' });
          this.readStampImage(tempFilePath, true, current);
        }
      });
    },

    // 按真实字节读取印章图片；allowConvert 为真时，对无法直接识别的格式再转码重试一次。
    readStampImage(tempFilePath, allowConvert, current) {
      const fail = () => { if (current()) this.showStampImageError('read_failed'); };
      const options = {
        filePath: tempFilePath,
        encoding: 'base64',
        success: (fileRes) => {
          if (!current()) return;
          if (!fileRes || !fileRes.data) return fail();
          const built = buildImageDataUrl(fileRes.data, { maxBytes: MAX_STAMP_IMAGE_BYTES });
          if (built.ok) {
            // 预览用本地文件路径，1.6MB 的 Data URL 只留在页面属性里，避免大 setData 卡顿。
            this._stampImageData = built.dataUrl;
            this.setData({ stampImagePreview: tempFilePath, stampFormError: '', stampImageReading: false });
            return;
          }
          if (built.reason === 'too_large') {
            this.showStampImageError('too_large');
            return;
          }
          // iPhone 原图等可能是 HEIC 等小程序不能直接识别的格式，先转码再按字节重新识别。
          if (allowConvert && typeof wx.compressImage === 'function') {
            this.convertStampImage(tempFilePath, current);
            return;
          }
          this.showStampImageError('unsupported');
        },
        fail
      };
      try { wx.getFileSystemManager().readFile(options); } catch (_) { fail(); }
    },

    convertStampImage(tempFilePath, current) {
      const fail = () => { if (current()) this.showStampImageError('unsupported'); };
      const options = {
        src: tempFilePath,
        quality: 92,
        success: (res) => {
          if (!current()) return;
          const convertedPath = res && res.tempFilePath;
          if (!convertedPath) {
            this.showStampImageError('unsupported');
            return;
          }
          this.readStampImage(convertedPath, false, current);
        },
        fail
      };
      try { wx.compressImage(options); } catch (_) { fail(); }
    },

    showStampImageError(reason) {
      if (reason === 'too_large') {
        showShortToast(stampCopy.imageTooLargeToast);
        this.setData({ stampFormError: stampCopy.imageTooLarge, stampImageReading: false });
        return;
      }
      if (reason === 'read_failed') {
        showShortToast(stampCopy.imageReadFailedToast);
        this.setData({ stampFormError: stampCopy.imageReadFailed, stampImageReading: false });
        return;
      }
      showShortToast(stampCopy.imageUnsupportedToast);
      this.setData({ stampFormError: stampCopy.imageUnsupported, stampImageReading: false });
    },

    async saveStamp() {
      if (this.data.loadingMap.saveStamp || this.data.stampImageReading) return;
      const form = this.data.stampForm;
      if (this.data.authorizationEnforced && !this.data.actionCapabilities[form.id ? 'audit.stamps.update' : 'audit.stamps.create']) {
        return showActionIssue('forbidden');
      }
      if (form.id && this.data.stampLoadError) return showActionIssue('unavailable');
      const request = orgSession.beginRequest(this, 'auditStampSave');
      const imageData = this._stampImageData || '';
      if (!form.name) { showShortToast(localeCopy.copy_76f2662073); return; }
      if (!imageData) { showShortToast(localeCopy.copy_9cf20101c9); return; }

      this.setLoading('saveStamp', true);
      try {
        const res = await this.callCloud('saveStamp', {
          id: form.id,
          name: form.name,
          imageData
        });
        if (!orgSession.isRequestCurrent(this, request)) return;
        if (res.status === 'success') {
          this.startCreateStamp();
          const title = form.id ? localeCopy.copy_161855b67c : localeCopy.copy_8e51c9c0df;
          if (!canReadAuditList(this.data, 'audit.stamps.read')) return showShortToast(title, 'success');
          await this.loadStamps(title);
          if (!orgSession.isRequestCurrent(this, request) || this.data.stampLoadError) return;
          if (!form.id && res.id && this.canEditStampGrants(this.data.stamps.find(stamp => stamp.id === res.id))) {
            this.openStampGrants({ currentTarget: { dataset: { id: res.id } } });
          }
        } else {
          showShortToast(res.message || localeCopy.copy_215e3c57da);
        }
      } catch (e) {
        if (!orgSession.isRequestCurrent(this, request)) return;
        showShortToast(getErrorText(e, localeCopy.copy_215e3c57da));
      } finally {
        if (orgSession.isRequestCurrent(this, request)) this.setLoading('saveStamp', false);
      }
    },

    async deleteStamp(e) {
      const id = e.currentTarget.dataset.id;
      const that = this;
      appToast.showModal({
        title: localeCopy.copy_7f31eec657,
        content: localeCopy.copy_22a8323f15,
        success: async function (modalRes) {
          if (!modalRes.confirm) return;
          try {
            const res = await that.callCloud('deleteStamp', { id: id });
            if (res.status === 'success') {
              await that.loadStamps(localeCopy.copy_a5d4679cf0);
            } else {
              showShortToast(res.message || localeCopy.copy_076bb5d383);
            }
          } catch (e) {
            showShortToast(getErrorText(e, localeCopy.copy_076bb5d383));
          }
        }
      });
    },

    // ═══════════════════════════════════════════════════════
    // Audit Submissions (Admin View)
    // ═══════════════════════════════════════════════════════

    async deleteAuditSubmission(e) {
      if (this.data.deletingAuditSubmission) return;
      if (!this.data.canDeleteAuditSubmissions) return showActionIssue('forbidden');
      const id = e.currentTarget.dataset.id;
      const request = orgSession.beginRequest(this, 'deleteAuditSubmission');
      this.setData({ deletingAuditSubmission: id });
      try {
        const preview = await this.callCloud('previewAuditSubmissionDeletion', { id });
        if (!orgSession.isRequestCurrent(this, request)) return;
        if (preview.status !== 'success') throw createResultError(preview, governanceCopy.failed);
        const confirmation = await new Promise(resolve => appToast.showModal({ title: governanceCopy.deleteTitle,
          content: governanceCopy.deleteBody.replace('{0}', preview.record.title),
          confirmText: governanceCopy.deleteConfirm, cancelText: governanceCopy.cancel,
          success: resolve, fail: () => resolve({ confirm: false }) }));
        if (!confirmation.confirm || !orgSession.isRequestCurrent(this, request)) return;
        const result = await this.callCloud('deleteAuditSubmission', { id, revision: preview.record.revision });
        if (!orgSession.isRequestCurrent(this, request)) return;
        if (result.status !== 'success') throw createResultError(result, governanceCopy.failed);
        this.setData({ auditSubmissions: this.data.auditSubmissions.filter(item => item.id !== id) });
        eventBus.emit('approval:done', { submissionId: id, deleted: true });
        if (result.cleanupPending) appToast.showModal({ title: governanceCopy.deleted, content: governanceCopy.cleanupPending, showCancel: false });
        await this.loadAuditSubmissions();
      } catch (error) {
        if (orgSession.isRequestCurrent(this, request) && !error.silent) {
          appToast.showModal({ title: governanceCopy.deleteTitle, content: getErrorText(error, governanceCopy.failed), showCancel: false });
        }
      } finally {
        if (orgSession.isRequestCurrent(this, request)) this.setData({ deletingAuditSubmission: '' });
      }
    },

    async loadAuditSubmissions() {
      const request = orgSession.beginRequest(this, 'auditSubmissions');
      if (!canReadAuditList(this.data, 'audit.submissions.read')) return;
      this.setLoading('auditSubmissions', true);
      try {
        const filters = this.data.auditSubmissionFilters;
        const res = await this.callCloud('listAllAuditSubmissions', {
          status: filters.status || '',
          limit: 50,
          offset: 0
        });
        if (!orgSession.isRequestCurrent(this, request) || !canReadAuditList(this.data, 'audit.submissions.read')) return;
        if (res.status !== 'success' || !Array.isArray(res.submissions)) throw createResultError(res, feedbackCopy.readFailed);
        this.setData({ auditSubmissions: res.submissions.map((item) => Object.assign({}, item, {
          createdAtText: formatAuditTime(item.createdAt, item.createdAtReviewStatus)
        })) });
      } catch (e) {
        if (!orgSession.isRequestCurrent(this, request) || !canReadAuditList(this.data, 'audit.submissions.read') || (e && e.silent)) return;
        this.setData({ auditSubmissions: [] });
        showShortToast(getErrorText(e, feedbackCopy.readFailed));
      } finally {
        if (orgSession.isRequestCurrent(this, request)) this.setLoading('auditSubmissions', false);
      }
    },

    onAuditSubmissionStatusFilter(e) {
      const statuses = ['', 'draft', 'pending', 'in_progress', 'rejected', 'approved', 'withdrawn'];
      const idx = parseInt(e.detail.value);
      this.setData({ 'auditSubmissionFilters.status': statuses[idx] || '' });
      this.loadAuditSubmissions();
    },

    async viewAuditProgress(e) {
      if (!canReadAuditList(this.data, 'audit.submissions.read')) return showActionIssue('forbidden');
      const submissionId = e.currentTarget.dataset.id;
      const request = orgSession.beginRequest(this, 'auditProgress');
      this.setLoading('auditProgress', true);
      try {
        const res = await this.callCloud('getAuditProgress', { submissionId: submissionId });
        if (!orgSession.isRequestCurrent(this, request) || !canReadAuditList(this.data, 'audit.submissions.read')) return;
        if (res.status === 'success') {
          const submissionStatus = res.submission.status;
          const currentStepIndex = res.submission.currentStepIndex || 0;
          const rawSteps = res.steps || [];

          // Build flow timeline from server events + steps
          let serverEvents = res.events || [];
          const flowTimeline = [];

          // 1. Build lifecycle nodes from REAL server events
          let lifecycleEvents = [];
          for (let ei = 0; ei < serverEvents.length; ei++) {
            let evt = serverEvents[ei];
            if (evt.eventType === 'submit' || evt.eventType === 'withdraw' || evt.eventType === 'resubmit') {
              lifecycleEvents.push(evt);
            }
          }

          // 2. Group steps by round
          const rounds = {};
          for (const s of rawSteps) {
            const r = s.round || 1;
            if (!rounds[r]) rounds[r] = [];
            rounds[r].push(s);
          }
          const roundKeys = Object.keys(rounds).sort((a, b) => Number(a) - Number(b));

          // 3. Find the first submit event (round 1)
          let initialSubmit = null;
          let usedEventIdx = 0;
          for (let ei2 = 0; ei2 < lifecycleEvents.length; ei2++) {
            if (lifecycleEvents[ei2].eventType === 'submit' && lifecycleEvents[ei2].round === 1) {
              initialSubmit = lifecycleEvents[ei2];
              usedEventIdx = ei2 + 1;
              break;
            }
          }

          // Only show submit if there IS a submit event
          if (initialSubmit) {
            flowTimeline.push({
              _key: 'lifecycle_submit',
              type: 'lifecycle', event: 'submit', label: localeCopy.copy_c94eb77b73,
              time: formatAuditTime(initialSubmit.createdAt, initialSubmit.createdAtReviewStatus), iconName: 'file'
            });
          }

          // 4. For each round, show steps with lifecycle events between
          let nextEventIdx = usedEventIdx;

          for (let ri = 0; ri < roundKeys.length; ri++) {
            const round = Number(roundKeys[ri]);
            const roundSteps = rounds[round].sort((a, b) => a.sort_order - b.sort_order);

            if (round > 1) {
              let resubmitEvt = null;
              for (let ei3 = nextEventIdx; ei3 < lifecycleEvents.length; ei3++) {
                if (lifecycleEvents[ei3].eventType === 'resubmit' && lifecycleEvents[ei3].round === round) {
                  resubmitEvt = lifecycleEvents[ei3];
                  nextEventIdx = ei3 + 1;
                  break;
                }
              }
              if (resubmitEvt) {
                flowTimeline.push({
                  _key: 'lifecycle_resubmit_r' + round,
                  type: 'lifecycle', event: 'resubmit', label: localeCopy.copy_aed5de2d69,
                  subLabel: localeCopy.roundLabel(round),
                  time: formatAuditTime(resubmitEvt.createdAt, resubmitEvt.createdAtReviewStatus),
                  iconName: 'edit'
                });
              } else {
                flowTimeline.push({
                  _key: 'lifecycle_resubmit_r' + round,
                  type: 'lifecycle', event: 'resubmit', label: localeCopy.copy_aed5de2d69,
                  subLabel: localeCopy.roundLabel(round), iconName: 'edit'
                });
              }
            }

            let hasProcessedSteps = false;
            let hasFutureSteps = false;

            for (const s of roundSteps) {
              let flowNodeClass, flowDotClass, flowIcon, flowStatusLabel, flowTagClass;

              // Build approver description
              const conditionView = buildConditions(s, auditConditionsCopy);
              const approverDesc = conditionView.summary;

              const actionMap = { pass: localeCopy.copy_8e2f75159e, sign: localeCopy.copy_49cbf30d6b, estamp: localeCopy.copy_7e6630535d, either: auditSigningCopy.either, both: localeCopy.copy_a63d02480e };
              const actionLabel = actionMap[s.actionType] || s.actionType || localeCopy.copy_8e2f75159e;

              if (s.status === 'rejected') {
                flowNodeClass = 'flow-node-rejected'; flowDotClass = 'flow-dot-rejected';
                flowIcon = 'cross'; flowStatusLabel = localeCopy.copy_70d7f7f742; flowTagClass = 'flow-tag-rejected';
              } else if (submissionStatus === 'approved') {
                flowNodeClass = 'flow-node-done'; flowDotClass = 'flow-dot-done';
                flowIcon = 'check'; flowStatusLabel = localeCopy.copy_2d8cba342c; flowTagClass = 'flow-tag-done';
              } else if (submissionStatus === 'pending' || submissionStatus === 'draft') {
                flowNodeClass = 'flow-node-pending'; flowDotClass = 'flow-dot-pending';
                flowIcon = 'number'; flowStatusLabel = localeCopy.copy_03c3f77e01; flowTagClass = 'flow-tag-pending';
              } else if (s.status === 'approved') {
                flowNodeClass = 'flow-node-done'; flowDotClass = 'flow-dot-done';
                flowIcon = 'check'; flowStatusLabel = localeCopy.copy_2d8cba342c; flowTagClass = 'flow-tag-done';
              } else if (s.sort_order === currentStepIndex && s.status === 'pending') {
                flowNodeClass = 'flow-node-active'; flowDotClass = 'flow-dot-active';
                flowIcon = 'number'; flowStatusLabel = localeCopy.copy_532a477356; flowTagClass = 'flow-tag-active';
                hasProcessedSteps = true;
              } else if (s.sort_order < currentStepIndex) {
                flowNodeClass = 'flow-node-done'; flowDotClass = 'flow-dot-done';
                flowIcon = 'check'; flowStatusLabel = localeCopy.copy_2d8cba342c; flowTagClass = 'flow-tag-done';
                hasProcessedSteps = true;
              } else {
                flowNodeClass = 'flow-node-pending'; flowDotClass = 'flow-dot-pending';
                flowIcon = 'number'; flowStatusLabel = localeCopy.copy_9baefe7c49; flowTagClass = 'flow-tag-pending';
                hasFutureSteps = true;
              }

              if (s.status === 'approved' || s.status === 'rejected') {
                hasProcessedSteps = true;
              }

              flowTimeline.push({
                _key: 'step_' + s.id,
                type: 'step', ...s,
                flowNodeClass, flowDotClass, flowIcon, flowStatusLabel, flowTagClass,
                approverDesc, conditionView, actionLabel,
                processedAtText: s.processed_at
                  ? formatAuditTime(s.processed_at, s.processed_atReviewStatus)
                  : ''
              });
            }

            // Inject separator
            if (hasProcessedSteps && hasFutureSteps) {
              let remainingCount = roundSteps.filter(function(rs) {
                return rs.status === 'pending' && rs.sort_order > currentStepIndex;
              }).length;
              if (remainingCount > 0) {
                let insertIdx = -1;
                for (let fi = 0; fi < flowTimeline.length; fi++) {
                  if (flowTimeline[fi].type === 'step' && flowTimeline[fi].flowStatusLabel === localeCopy.copy_9baefe7c49) {
                    insertIdx = fi;
                    break;
                  }
                }
                if (insertIdx > 0) {
                  flowTimeline.splice(insertIdx, 0, {
                    _key: 'separator_r' + round + '_remaining',
                    type: 'separator',
                    label: localeCopy.pendingSteps(remainingCount)
                  });
                }
              }
            }
          }

          // 5. Remaining lifecycle events after last round
          for (let ei4 = nextEventIdx; ei4 < lifecycleEvents.length; ei4++) {
            let lateEvt = lifecycleEvents[ei4];
            if (lateEvt.eventType === 'withdraw') {
              flowTimeline.push({
                _key: 'lifecycle_withdraw_' + lateEvt.id,
                type: 'lifecycle', event: 'withdraw', label: localeCopy.copy_0f438fa581,
                time: formatAuditTime(lateEvt.createdAt, lateEvt.createdAtReviewStatus), iconName: 'chevron-right'
              });
            } else if (lateEvt.eventType === 'resubmit') {
              flowTimeline.push({
                _key: 'lifecycle_resubmit_late_' + lateEvt.id,
                type: 'lifecycle', event: 'resubmit', label: localeCopy.copy_aed5de2d69,
                subLabel: localeCopy.roundLabel(lateEvt.round || 1),
                time: formatAuditTime(lateEvt.createdAt, lateEvt.createdAtReviewStatus), iconName: 'edit'
              });
            }
          }

          this.setData({
            auditSubmissionDetail: { ...res, flowTimeline: flowTimeline },
            auditSubmissionDetailVisible: true
          });
        } else {
          showShortToast(res.message || localeCopy.copy_e52119b17e);
        }
      } catch (e) {
        if (!orgSession.isRequestCurrent(this, request) || !canReadAuditList(this.data, 'audit.submissions.read') || (e && e.silent)) return;
        showShortToast(getErrorText(e, localeCopy.copy_e52119b17e));
      } finally {
        if (orgSession.isRequestCurrent(this, request)) this.setLoading('auditProgress', false);
      }
    },

    previewAuditFile(e) {
      const fileId = e.currentTarget.dataset.fileId;
      const fileName = e.currentTarget.dataset.fileName || '';
      if (!fileId) return;
      openAuditFile({ fileId: fileId, fileName: fileName });
    },

    closeAuditSubmissionDetail() {
      this.setData({ auditSubmissionDetailVisible: false });
    },

    // ═══════════════════════════════════════════════════════
    // Verification Management
    // ═══════════════════════════════════════════════════════

    async loadVerificationPermissions(savedTitle) {
      if (this.data.authorizationEnforced && !this.data.actionCapabilities['audit.verification.read']) {
        this.setData({ verificationPermissions: [] });
        return;
      }
      const request = orgSession.beginRequest(this, 'auditVerification');
      this.setLoading('auditVerification', true);
      try {
        const res = await this.callCloud('listVerificationPermissions', {});
        if (!orgSession.isRequestCurrent(this, request)) return;
        if (res.status !== 'success' || !Array.isArray(res.permissions)) throw createResultError(res, feedbackCopy.readFailed);
        this.setData({ verificationPermissions: res.permissions });
      } catch (e) {
        if (!orgSession.isRequestCurrent(this, request) || (e && e.silent)) return;
        this.setData({ verificationPermissions: [] });
        const message = getErrorText(e, feedbackCopy.readFailed);
        if (typeof savedTitle === 'string') appToast.showModal({ title: savedTitle, content: message, showCancel: false });
        else showShortToast(message);
      } finally {
        if (orgSession.isRequestCurrent(this, request)) this.setLoading('auditVerification', false);
      }
    },

    onVerificationGrantHrInput(e) {
      this.setData({ verificationGrantHrId: e.detail.value });
    },

    async grantVerificationPermission() {
      if (this.data.authorizationEnforced) return showActionIssue('forbidden');
      const hrId = this.data.verificationGrantHrId;
      if (!hrId) { showShortToast(localeCopy.copy_e5d78a79f7); return; }
      try {
        const res = await this.callCloud('saveVerificationPermission', {
          granteeHrId: hrId,
          action: 'grant'
        });
        if (res.status === 'success') {
          this.setData({ verificationGrantHrId: '', verificationGrantHrName: '' });
          await this.loadVerificationPermissions(localeCopy.copy_31f5d1514b);
        } else {
          showShortToast(res.message || localeCopy.copy_5a0e81ddd2);
        }
      } catch (e) {
        showShortToast(getErrorText(e, localeCopy.copy_5a0e81ddd2));
      }
    },

    async revokeVerificationPermission(e) {
      if (this.data.authorizationEnforced) return showActionIssue('forbidden');
      const hrId = e.currentTarget.dataset.hrId;
      const that = this;
      appToast.showModal({
        title: localeCopy.copy_d6c748ac95,
        content: localeCopy.copy_c73a8aa49d,
        success: async function (modalRes) {
          if (!modalRes.confirm) return;
          if (that.data.authorizationEnforced) return showActionIssue('forbidden');
          try {
            const res = await that.callCloud('saveVerificationPermission', {
              granteeHrId: hrId,
              action: 'revoke'
            });
            if (res.status === 'success') {
              await that.loadVerificationPermissions(localeCopy.copy_c2eabcfd63);
            } else {
              showShortToast(res.message || localeCopy.copy_8351ecc192);
            }
          } catch (e) {
            showShortToast(getErrorText(e, localeCopy.copy_8351ecc192));
          }
        }
      });
    },

    onVerificationInputNumber(e) {
      const verificationInputNumber = e.detail.value;
      if (verificationInputNumber === this.data.verificationInputNumber) return;
      orgSession.beginRequest(this, 'auditVerificationChain');
      this.setData({ verificationInputNumber, verificationResult: null, 'loadingMap.verifyChain': false });
    },

    onVerificationInputId(e) {
      this.setData({ verificationInputId: e.detail.value });
    },

    chooseVerifyFile() {
      if (this.data.authorizationEnforced && !this.data.actionCapabilities['audit.verification.verify']) return showActionIssue('forbidden');
      if (this.data.verificationFileReading) return;
      const current = fileSelection(this, '_verifyFileOwner');
      inputFile({
        count: 1,
        type: 'all',
        success: res => {
          if (!current()) return;
          const file = res.tempFiles && res.tempFiles[0];
          if (!file) return;
          const tooLarge = file.size > 10 * 1024 * 1024;
          orgSession.beginRequest(this, 'auditVerificationChain');
          this._verificationFileBase64 = '';
          this.setData({ verificationFilePath: '', verificationFileName: '', verificationFileSize: 0, verificationResult: null,
            verificationFileReading: !tooLarge, 'loadingMap.verifyChain': false });
          if (tooLarge) return showShortToast(require('../../../../../locales/zh-CN/signingEvidence').fileTooLarge);
          const fail = () => {
            if (!current()) return;
            this.setData({ verificationFileReading: false });
            showShortToast(localeCopy.copy_03d69a9d28);
          };
          try {
            wx.getFileSystemManager().readFile({
              filePath: file.path,
              encoding: 'base64',
              success: result => {
                if (!current()) return;
                if (!result || typeof result.data !== 'string' || !result.data) return fail();
                this._verificationFileBase64 = result.data;
                this.setData({ verificationFilePath: file.path, verificationFileName: file.name,
                  verificationFileSize: file.size, verificationFileReading: false });
              },
              fail
            });
          } catch (_) { fail(); }
        }
      });
    },

    onVerificationModeChange(e) {
      const verificationMode = ['number', 'file'][e.detail.value] || 'number';
      if (verificationMode === this.data.verificationMode) return;
      this._verifyFileOwner = null;
      orgSession.beginRequest(this, 'auditVerificationChain');
      this.setData({ verificationMode, verificationResult: null, verificationFileReading: false, 'loadingMap.verifyChain': false });
    },

    async verifySubmissionChain() {
      if (this.data.verificationFileReading || this.data.loadingMap.verifyChain) return;
      if (this.data.authorizationEnforced && !this.data.actionCapabilities['audit.verification.verify']) return showActionIssue('forbidden');
      const request = orgSession.beginRequest(this, 'auditVerificationChain');
      const params = {};
      const mode = this.data.verificationMode || 'number';

      if (mode === 'number') {
        const number = this.data.verificationInputNumber;
        if (!number) { showShortToast(localeCopy.copy_93eb240494); return; }
        params.submissionNumber = number;
      } else if (mode === 'file') {
        const fileB64 = this._verificationFileBase64;
        if (!fileB64) { showShortToast(localeCopy.copy_cbf65b3559); return; }
        params.fileBase64 = fileB64;
      }

      this.setData({ verificationResult: null, 'loadingMap.verifyChain': true });
      try {
        const res = await this.callCloud('verifySignatureChain', params);
        if (!orgSession.isRequestCurrent(this, request)) return;
        if (res.status === 'success') {
          this.setData({ verificationResult: presentVerificationResponse(res) });
        } else {
          showShortToast(res.message || localeCopy.copy_b791913c7a);
        }
      } catch (e) {
        if (!orgSession.isRequestCurrent(this, request)) return;
        showShortToast(getErrorText(e, localeCopy.copy_b791913c7a));
      } finally {
        if (orgSession.isRequestCurrent(this, request)) this.setLoading('verifyChain', false);
      }
    },

    async selectVerificationMatch(e) {
      if (this.data.authorizationEnforced && !this.data.actionCapabilities['audit.verification.verify']) return showActionIssue('forbidden');
      if (this.data.verificationFileReading || this.data.loadingMap.verifyChain) return;
      const submissionId = e.detail && e.detail.submissionId
        ? e.detail.submissionId
        : e.currentTarget.dataset.submissionId;
      const params = buildMatchVerificationParams(this.data.verificationResult, submissionId, this.data.verificationMode === 'file' ? this._verificationFileBase64 : '');
      if (!params || params.submissionId === String(this.data.verificationResult && this.data.verificationResult.submissionId || '')) return;
      const request = orgSession.beginRequest(this, 'auditVerificationChain');
      this.setLoading('verifyChain', true);
      try {
        const res = await this.callCloud('verifySignatureChain', params);
        if (!orgSession.isRequestCurrent(this, request)) return;
        if (res.status === 'success') {
          this.setData({ verificationResult: presentVerificationResponse(res) });
        } else {
          if (res.status === 'forbidden') this.setData({ verificationResult: null });
          showShortToast(res.message || localeCopy.copy_b791913c7a);
        }
      } catch (error) {
        if (!orgSession.isRequestCurrent(this, request)) return;
        if (error && (error.status === 'forbidden' || error.statusCode === 403)) this.setData({ verificationResult: null });
        showShortToast(getErrorText(error, localeCopy.copy_b791913c7a));
      } finally {
        if (orgSession.isRequestCurrent(this, request)) this.setLoading('verifyChain', false);
      }
    },

    // ═══════════════════════════════════════════════════════
    // Personnel Picker (single-select, confirm pattern)
    // ═══════════════════════════════════════════════════════

    async openAuditPersonnelPicker(e) {
      const target = e.currentTarget.dataset.target;
      const label = e.currentTarget.dataset.label || localeCopy.copy_f262abee38;
      let candidates = this._hrList || [];
      if (target === 'grantHrId') {
        if (this.data.authorizationEnforced) return showActionIssue('forbidden');
        if (this.data.loadingMap.auditVerificationCandidates) return;
        this.setLoading('auditVerificationCandidates', true);
        try {
          const result = await this.callCloud('listAuditVerificationCandidates', {});
          if (this.data.authorizationEnforced) return showActionIssue('forbidden');
          if (result.status !== 'success') throw createResultError(result, localeCopy.copy_b791913c7a);
          candidates = result.candidates || [];
        } catch (error) {
          if (!error.silent) showShortToast(getErrorText(error, localeCopy.copy_b791913c7a));
          return;
        } finally {
          this.setLoading('auditVerificationCandidates', false);
        }
      }
      this._auditPersonnelSource = candidates;

      // Pre-populate selectedId from the current target field
      let selectedId = '';
      if (target === 'starterHrId') selectedId = this.data.auditTemplateForm.starterHrId;
      else if (target === 'stepHrId') selectedId = this.data.auditTemplateStepForm.approverHrId;
      else if (target === 'grantHrId') selectedId = this.data.verificationGrantHrId;

      this.setData({
        auditPersonnelPickerVisible: true,
        auditPersonnelPickerTarget: target,
        auditPersonnelPickerLabel: label,
        auditPersonnelPickerSelectedId: String(selectedId || ''),
        auditPersonnelPickerValue: selectedId
          ? candidates.filter(function(item) { return String(item.id) === String(selectedId); })
          : [],
        auditPersonnelPickerOptions: candidates
      });
    },

    closeAuditPersonnelPicker() {
      this._auditPersonnelSource = [];
      this.setData({ auditPersonnelPickerVisible: false, auditPersonnelPickerOptions: [], auditPersonnelPickerValue: [] });
    },

    confirmSharedAuditPersonnelPicker(e) {
      const keys = e.detail && Array.isArray(e.detail.keys) ? e.detail.keys : [];
      const items = e.detail && Array.isArray(e.detail.items) ? e.detail.items : [];
      const selected = items[0] || {};
      this.setData({ auditPersonnelPickerSelectedId: selected.hrId || selected.id || keys[0] || '' }, () => this.confirmAuditPersonnelPicker());
    },

    confirmAuditPersonnelPicker() {
      let selectedId = this.data.auditPersonnelPickerSelectedId;
      if (!selectedId) {
        showShortToast(localeCopy.copy_e0922834ac);
        return;
      }

      let hrList = this._auditPersonnelSource || [];
      let person = hrList.find(function (item) { return String(item.id) === String(selectedId); });
      let hrId = String(selectedId);
      let hrName = person ? person.name : selectedId;

      let target = this.data.auditPersonnelPickerTarget;
      switch (target) {
        case 'starterHrId':
          this.setData({
            'auditTemplateForm.starterHrId': hrId,
            'auditTemplateForm.starterHrName': hrName
          });
          break;
        case 'stepHrId':
          this.setData({
            'auditTemplateStepForm.approverHrId': hrId,
            'auditTemplateStepForm.approverHrName': hrName
          });
          break;
        case 'grantHrId':
          this.setData({
            verificationGrantHrId: hrId,
            verificationGrantHrName: hrName
          });
          break;
      }

      this.closeAuditPersonnelPicker();
    },

    clearAuditPersonnel(e) {
      let target = e.currentTarget.dataset.target;
      switch (target) {
        case 'starterHrId':
          this.setData({
            'auditTemplateForm.starterHrId': '',
            'auditTemplateForm.starterHrName': ''
          });
          break;
        case 'stepHrId':
          this.setData({
            'auditTemplateStepForm.approverHrId': '',
            'auditTemplateStepForm.approverHrName': ''
          });
          break;
        case 'grantHrId':
          this.setData({
            verificationGrantHrId: '',
            verificationGrantHrName: ''
          });
          break;
      }
    },


  }
});
