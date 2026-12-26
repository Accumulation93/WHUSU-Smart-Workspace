const appToast = require('../../../../../utils/appToast');
const showActionIssue = require('../../../../../utils/actionFeedback');
const auditSigningCopy = require('../../../../../locales/zh-CN/auditSigning');
const auditConditionsCopy = require('../../../../../locales/zh-CN/auditConditions');
const natureCopy = require('../../../../../locales/zh-CN/identityNatureRelations');
const commonCopy = require('../../../../../locales/zh-CN/common');
const { buildConditions, buildStarterConditions } = require('../../../../../utils/auditConditionView');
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
const { buildImageDataUrl, MAX_IMAGE_BYTES: MAX_STAMP_IMAGE_BYTES } = require('../../../../../utils/imageDataUrl');
const selectionCopy = require('../../../../../locales/zh-CN/scoringExtension');
const { showShortToast, getErrorText } = utils;

function auditIds(value) {
  return [...new Set(String(value || '').split(',').map(id => id.trim()).filter(Boolean))];
}

function auditGroupOptions(data) {
  const names = new Map((data.departmentList || []).map(item => [String(item.id), item.name]));
  return (data.workGroupList || []).map(group => {
    const deptId = String(group.departmentId || '');
    const departmentName = names.get(deptId) || group.departmentName || (deptId ? selectionCopy.visibilityGroups.unavailableOption : '');
    return { id: String(group.id), name: group.name, deptId, departmentName };
  });
}

function selectedAuditGroups(data, value) {
  const options = new Map(auditGroupOptions(data).map(item => [item.id, item]));
  return auditIds(value).map(id => options.get(id) || { id, name: selectionCopy.visibilityGroups.unavailableOption });
}

function auditGroupIssue(data, form) {
  if (form.conditionType !== 'identity_scope' || form.workGroupScope !== 'specific') return '';
  if (data.authorizationEnforced && !data.auditTemplateDirectoryReady) return feedbackCopy.readFailed;
  const ids = new Set(auditIds(form.specificWorkGroupId));
  if (!ids.size) return localeCopy.copy_4c3b518dca;
  const options = auditGroupOptions(data);
  const selected = options.filter(item => ids.has(item.id));
  if (selected.length !== ids.size) return selectionCopy.participantScope.unavailable;
  if (form.departmentScope !== 'specific') return '';
  const departments = new Set(auditIds(form.specificDepartmentId));
  if (!departments.size) return localeCopy.copy_4c3b518dca;
  if (selected.some(item => !departments.has(item.deptId))) return selectionCopy.participantScope.groupMismatch;
  const covered = new Set(selected.map(item => item.deptId));
  const missing = options.find(item => departments.has(item.deptId) && !covered.has(item.deptId));
  return missing ? localeCopy.departmentWorkGroupRequired(missing.departmentName) : '';
}

function assignmentName(item) {
  return [item.name, item.assignmentLabel].filter(Boolean).join(' · ');
}

function conditionNature(form) {
  // 指定岗位和提交人没有工作性质控件。空数组不符合接口约定，旧规则的非空限制保留。
  return form.conditionType === 'identity_scope' || (form.natureIds || []).length ? form.natureIds : null;
}

module.exports = Behavior({
  data: {
    auditSigningCopy,
    auditFeedbackCopy: feedbackCopy,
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
      personHrIds: '', personHrNames: '', assignmentIds: '', assignmentNames: ''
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
      personHrIds: '', personHrNames: '', assignmentIds: '', assignmentNames: ''
    },
    auditStarterConditionEditingIndex: -1,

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
    verificationFileBase64: '',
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
    async toggleAuditNature(e) {
      const prefix = e.currentTarget.dataset.target === 'starter' ? 'auditStarterConditionForm' : 'auditStepConditionForm';
      const form = this.data[prefix], id = e.currentTarget.dataset.id, current = form.natureIds || [];
      const next = current.includes(id) ? current.filter(value => value !== id) : current.concat(id);
      const selected = String(form.specificIdentityId || '').split(',').filter(Boolean);
      const invalid = (this.data.identityList || []).filter(item => selected.includes(item.id) && !(item.natureIds || []).some(value => next.includes(value)));
      if(invalid.length){const answer=await new Promise(resolve=>appToast.showModal({title:natureCopy.incompatibleSelectionTitle,content:[natureCopy.incompatibleSelectionHelp].concat(invalid.map(item=>item.name)).join('\n'),confirmText:natureCopy.clearIncompatibleSelection,cancelText:commonCopy.actions.cancel,success:result=>resolve(result.confirm),fail:()=>resolve(false)}));if(!answer||this.data[prefix]!==form)return;}
      const kept=selected.filter(value=>!invalid.some(item=>item.id===value));
      this.setData({[prefix+'.natureIds']:next,[prefix+'.natureSelection']:next.reduce((result,value)=>{result[value]=true;return result;},{}),[prefix+'.specificIdentityId']:kept.join(','),[prefix+'.specificIdentityName']:kept.map(value=>this._auditIdentityName(value)).join('、')});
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
      this.setData({ auditTemplateDirectoryReady: false, auditTemplateDirectoryError: '' });
      try {
        const result = await this.callCloud('getAuditTemplateEditorData', {});
        if (!orgSession.isRequestCurrent(this, request)) return;
        if (result.status !== 'success' || !result.data) throw createResultError(result, feedbackCopy.readFailed);
        this._hrList = result.data.people || [];
        this.setData({ departmentList: result.data.departments || [], identityList: result.data.identities || [],
          workGroupList: result.data.workGroups || [], auditNatureList: result.data.natures || [],
          auditTemplateDirectoryReady: true }, () => {
          if (orgSession.isRequestCurrent(this, request) && this.data.auditFlowTemplates.length) {
            this.setData({ auditFlowTemplates: this.presentAuditFlowTemplates(this.data.auditFlowTemplates) });
          }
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
            assignmentLabel: job.assignmentLabel || '',
            assignmentNatureLabel: job.assignmentNatureName || job.assignmentNatureLabel || '',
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

    async loadAuditFlowTemplates() {
      const request = orgSession.beginRequest(this, 'auditFlowTemplates');
      this.setLoading('auditTemplates', true);
      try {
        const res = await this.callCloud('listAuditFlowTemplates', {});
        if (!orgSession.isRequestCurrent(this, request)) return;
        if (res.status !== 'success') throw createResultError(res, feedbackCopy.readFailed);
        this.setData({ auditFlowTemplates: this.presentAuditFlowTemplates(res.templates || []), auditTemplateLoadError: '' });
      } catch (error) {
        if (!orgSession.isRequestCurrent(this, request) || (error && error.silent)) return;
        const message = getErrorText(error, feedbackCopy.readFailed);
        this.setData({ auditTemplateLoadError: message });
        showShortToast(message);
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
        auditStarterConditionEditorVisible: false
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
        auditStarterConditionEditorVisible: false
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
      this.setData({ auditTemplateStepEditorVisible: false });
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
        this.setData({
          auditStepConditionForm: {
            natureIds: cond.natureIds, natureSelection: (cond.natureIds || []).reduce((result,id)=>{result[id]=true;return result;},{}), legacyNature: cond.natureIds == null,
            conditionType: cond.conditionType || 'identity_scope',
            departmentScope: cond.departmentScope || 'all',
            specificDepartmentId: cond.specificDepartmentId || '',
            specificDepartmentName: cond._deptName || cond.specificDepartmentName || this._auditDeptName(cond.specificDepartmentId),
            workGroupScope: cond.workGroupScope || 'all',
            specificWorkGroupId: cond.specificWorkGroupId || '',
            specificWorkGroupName: cond._wgName || cond.specificWorkGroupName || this._auditWgName(cond.specificWorkGroupId),
            selectedGroups: selectedAuditGroups(this.data, cond.specificWorkGroupId),
            identityScope: cond.identityScope || 'all',
            specificIdentityId: cond.specificIdentityId || '',
            specificIdentityName: cond._identName || cond.specificIdentityName || this._auditIdentityName(cond.specificIdentityId),
            personHrIds: cond.personHrIds || '',
            personHrNames: cond.personHrNames || (cond._personNames ? cond._personNames.join('、') : ''),
            assignmentIds: cond.assignmentIds || '',
            assignmentNames: cond.assignmentNames || (cond._assignmentNames ? cond._assignmentNames.join('、') : '')
          },
          auditStepConditionEditingIndex: index,
          auditStepConditionEditorVisible: true,
          _auditConditionTarget: 'step'
        });
      } else {
        this.setData({
          auditStepConditionForm: {
            natureIds: [], natureSelection: {}, legacyNature: false,
            conditionType: 'identity_scope',
            departmentScope: 'all', specificDepartmentId: '', specificDepartmentName: '',
            workGroupScope: 'all', specificWorkGroupId: '', specificWorkGroupName: '',
            identityScope: 'all', specificIdentityId: '', specificIdentityName: '',
            personHrIds: '', personHrNames: '', assignmentIds: '', assignmentNames: ''
          },
          auditStepConditionEditingIndex: -1,
          auditStepConditionEditorVisible: true,
          _auditConditionTarget: 'step'
        });
      }
    },

    closeStepConditionEditor() {
      this.setData({ auditStepConditionEditorVisible: false });
    },

    onConditionTypeChange(e) {
      this.setData({ 'auditStepConditionForm.conditionType': ['identity_scope', 'person', 'submitter'][e.detail.value] || 'identity_scope' });
    },

    onConditionScopeChange(e) {
      let field = e.currentTarget.dataset.field;
      let scopes = ['all', 'specific', 'own'];
      let scopeLabels = [localeCopy.copy_31d4595959, localeCopy.copy_2aad29e5cf, localeCopy.copy_4b405169cb];
      let idx = parseInt(e.detail.value);
      this.setData({ ['auditStepConditionForm.' + field]: scopes[idx] || 'all' });
    },

    async confirmStepCondition() {
      let cond = this.data.auditStepConditionForm;
      const issue = auditGroupIssue(this.data, cond);
      if (issue) return showShortToast(issue);
      if(cond.conditionType === 'identity_scope' && !await this._confirmAuditNature(cond)) return;
      let newCond = {
        conditionType: cond.conditionType, natureIds: conditionNature(cond)
      };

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
      if (c.conditionType === 'person') {
        const available = this._auditAssignmentOptions();
        const ids = auditIds(c.assignmentIds);
        r._assignmentNames = ids.map(id => available.has(id) ? assignmentName(available.get(id)) : '').filter(Boolean);
        r.assignmentNames = ids.map(id => available.has(id) && assignmentName(available.get(id)) || selectionCopy.unavailableAssignment).join('、');
        if (!ids.length && c.personHrIds) r.assignmentNames = selectionCopy.unavailableAssignment;
        r.personHrNames = r.assignmentNames;
        r._personNames = r._assignmentNames.slice();
      } else {
        // Handle comma-separated IDs for specific fields
        if (c.departmentScope === 'specific' && c.specificDepartmentId) {
          let deptIds = c.specificDepartmentId.split(',').map(function(s) { return s.trim(); }).filter(Boolean);
          r._deptNames = deptIds.map(function(did) { return this._auditDeptName(did); }.bind(this)).filter(Boolean);
          r._deptName = r._deptNames.join('、');
        } else {
          r._deptNames = [];
          r._deptName = '';
        }
        if (c.workGroupScope === 'specific' && c.specificWorkGroupId) {
          let wgIds = c.specificWorkGroupId.split(',').map(function(s) { return s.trim(); }).filter(Boolean);
          r._wgNames = wgIds.map(function(wid) { return this._auditWgName(wid); }.bind(this)).filter(Boolean);
          r._wgName = r._wgNames.join('、');
        } else {
          r._wgNames = [];
          r._wgName = '';
        }
        if (c.identityScope === 'specific' && c.specificIdentityId) {
          let identIds = c.specificIdentityId.split(',').map(function(s) { return s.trim(); }).filter(Boolean);
          r._identNames = identIds.map(function(iid) { return this._auditIdentityName(iid); }.bind(this)).filter(Boolean);
          r._identName = r._identNames.join('、');
        } else {
          r._identNames = [];
          r._identName = '';
        }
      }
      const countIds = value => String(value || '').split(',').map(value => value.trim()).filter(Boolean).length;
      const fact = { conditionType: r.conditionType, personKind: r.assignmentIds ? 'assignment' : 'person', personNames: r._assignmentNames || [],
        natureIds:r.natureIds,natureNames:(this.data.auditNatureList||[]).filter(item=>(r.natureIds||[]).includes(item.id)).map(item=>item.name),
        departmentScope: r.departmentScope, departmentNames: r._deptNames || [],
        identityScope: r.identityScope, identityNames: r._identNames || [],
        workGroupScope: r.workGroupScope, workGroupNames: r._wgNames || [] };
      fact.unresolved = r.conditionType === 'person' ? !countIds(r.assignmentIds) || fact.personNames.length !== countIds(r.assignmentIds)
        : [['department','specificDepartmentId'],['identity','specificIdentityId'],['workGroup','specificWorkGroupId']].some(([key,idKey]) =>
          r[key+'Scope'] === 'specific' && (!countIds(r[idKey]) || fact[key+'Names'].length !== countIds(r[idKey])));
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
      let departments = [];
      const filters = [];
      if (target === 'specificDepartmentId') {
        items = this.data.departmentList || [];
      } else if (target === 'specificIdentityId') {
        const natures = new Set(form.natureIds || []);
        if (!natures.size) return showShortToast(natureCopy.selectNatureRequired);
        items = (this.data.identityList || []).filter(item => (item.natureIds || []).some(id => natures.has(id)));
      } else if (target === 'specificWorkGroupId') {
        const names = new Map((this.data.departmentList || []).map(item => [String(item.id), item.name]));
        const groups = new Map();
        if (form.departmentScope === 'specific') {
          for (const deptId of auditIds(form.specificDepartmentId)) {
            groups.set(deptId, {deptId, deptName: names.get(deptId) || selectionCopy.visibilityGroups.unavailableOption, workGroups: []});
          }
        }
        items = [];
        for (const group of auditGroupOptions(this.data)) {
          const deptId = group.deptId;
          if (groups.size && !groups.has(deptId)) continue;
          items.push(group);
          if (groups.has(deptId)) groups.get(deptId).workGroups.push({id: String(group.id)});
        }
        departments = [...groups.values()];
        if (!departments.length) {
          const labels = new Map();
          for (const item of items) {
            if (item.deptId) labels.set(item.deptId, item.departmentName);
          }
          if (labels.size) filters.push({
            key: 'deptId', label: selectionCopy.participantScope.department,
            options: [...labels].map(([id, name]) => ({id, name}))
          });
        }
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
        _auditConditionTarget: owner,
        auditMultiPickerTarget: target,
        auditMultiPickerTitle: title || localeCopy.copy_c47f370afa,
        auditMultiPickerItems: options,
        auditMultiPickerValue: selected,
        auditMultiPickerFilters: filters,
        auditMultiPickerDeptTabs: departments,
        auditMultiPickerVisible: true
      });
    },

    closeAuditAssignmentPicker() {
      this.setData({auditAssignmentPickerVisible: false, auditAssignmentPickerOptions: [], auditAssignmentPickerValue: [], auditAssignmentPickerHint: ''});
    },

    confirmAuditAssignmentPicker(e) {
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
        [prefix + '.assignmentNames']: names,
        [prefix + '.personHrNames']: names,
        auditAssignmentPickerVisible: false, auditAssignmentPickerOptions: [], auditAssignmentPickerValue: [], auditAssignmentPickerHint: ''
      });
    },

    closeAuditMultiPicker() {
      this.setData({auditMultiPickerVisible: false, auditMultiPickerItems: [], auditMultiPickerValue: [], auditMultiPickerFilters: [], auditMultiPickerDeptTabs: []});
    },

    confirmAuditMultiPicker(e) {
      if (!this.data.auditMultiPickerVisible || (this.data.authorizationEnforced && !this.data.auditTemplateDirectoryReady)) return showActionIssue('unavailable');
      const target = this.data.auditMultiPickerTarget;
      const selected = new Set(e.detail && Array.isArray(e.detail.ids) ? e.detail.ids : []);
      if (!selected.size) return showShortToast(localeCopy.copy_4c3b518dca);
      const items = new Map(this.data.auditMultiPickerItems.filter(item => !item.removeOnly).map(item => [item.id, item]));
      const ids = [...selected];
      if (ids.some(id => !items.has(id))) return showShortToast(selectionCopy.participantScope.unavailable);
      for (const tab of this.data.auditMultiPickerDeptTabs) {
        if (tab.workGroups.length && !tab.workGroups.some(group => selected.has(group.id))) {
          return showShortToast(localeCopy.departmentWorkGroupRequired(tab.deptName));
        }
      }
      const prefix = this.data._auditConditionTarget === 'starter' ? 'auditStarterConditionForm' : 'auditStepConditionForm';
      this.setData({
        [prefix + '.' + target]: ids.join(','),
        ...(target === 'specificWorkGroupId' ? { [prefix + '.selectedGroups']: ids.map(id => items.get(id)) } : {}),
        [prefix + '.' + target.replace(/Id(s?)$/, 'Name$1')]: ids.map(id => items.get(id).name).join('、'),
        auditMultiPickerVisible: false, auditMultiPickerItems: [], auditMultiPickerValue: [], auditMultiPickerFilters: [], auditMultiPickerDeptTabs: []
      });
    },

    // Clear a field in the condition form (e.g., personHrIds)
    onStepConditionFieldClear(e) {
      let field = e.currentTarget.dataset.field;
      let update = {};
      update['auditStepConditionForm.' + field] = '';
      if (field === 'specificWorkGroupId') update['auditStepConditionForm.selectedGroups'] = [];
      update['auditStepConditionForm.' + field.replace(/Id(s?)$/, 'Name$1')] = '';
      if (field === 'personHrIds') {
        update['auditStepConditionForm.assignmentIds'] = '';
        update['auditStepConditionForm.assignmentNames'] = '';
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
            specificDepartmentName: c._deptName || c.specificDepartmentName || this._auditDeptName(c.specificDepartmentId),
            workGroupScope: c.workGroupScope || 'all',
            specificWorkGroupId: c.specificWorkGroupId || '',
            specificWorkGroupName: c._wgName || c.specificWorkGroupName || this._auditWgName(c.specificWorkGroupId),
            selectedGroups: selectedAuditGroups(this.data, c.specificWorkGroupId),
            identityScope: c.identityScope || 'all',
            specificIdentityId: c.specificIdentityId || '',
            specificIdentityName: c._identName || c.specificIdentityName || this._auditIdentityName(c.specificIdentityId),
            personHrIds: c.personHrIds || '',
            personHrNames: c.personHrNames || (c._personNames ? c._personNames.join('、') : ''),
            assignmentIds: c.assignmentIds || '',
            assignmentNames: c.assignmentNames || (c._assignmentNames ? c._assignmentNames.join('、') : '')
          },
          auditStarterConditionEditingIndex: index,
          auditStarterConditionEditorVisible: true
        });
      } else {
        this.setData({
          auditStarterConditionForm: {
            natureIds: [], natureSelection: {}, legacyNature: false,
            conditionType: 'identity_scope',
            departmentScope: 'all', specificDepartmentId: '', specificDepartmentName: '',
            workGroupScope: 'all', specificWorkGroupId: '', specificWorkGroupName: '',
            identityScope: 'all', specificIdentityId: '', specificIdentityName: '',
            personHrIds: '', personHrNames: '', assignmentIds: '', assignmentNames: ''
          },
          auditStarterConditionEditingIndex: -1,
          auditStarterConditionEditorVisible: true
        });
      }
      this.setData({ _auditConditionTarget: 'starter' });
    },

    closeStarterConditionEditor() {
      this.setData({ auditStarterConditionEditorVisible: false });
    },

    onStarterConditionTypeChange(e) {
      this.setData({ 'auditStarterConditionForm.conditionType': ['identity_scope', 'person'][e.detail.value] || 'identity_scope' });
    },

    onStarterConditionScopeChange(e) {
      let field = e.currentTarget.dataset.field;
      let scopes = ['all', 'specific']; // starter has no 'own' — starter IS the submitter
      let idx = parseInt(e.detail.value);
      this.setData({ ['auditStarterConditionForm.' + field]: scopes[idx] || 'all' });
    },

    async confirmStarterCondition() {
      let cond = this.data.auditStarterConditionForm;
      const issue = auditGroupIssue(this.data, cond);
      if (issue) return showShortToast(issue);
      if(cond.conditionType === 'identity_scope' && !await this._confirmAuditNature(cond)) return;
      let newCond = { conditionType: cond.conditionType, natureIds: conditionNature(cond) };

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
      if (field === 'specificWorkGroupId') update['auditStarterConditionForm.selectedGroups'] = [];
      update['auditStarterConditionForm.' + field.replace(/Id(s?)$/, 'Name$1')] = '';
      if (field === 'personHrIds') {
        update['auditStarterConditionForm.assignmentIds'] = '';
        update['auditStarterConditionForm.assignmentNames'] = '';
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
          showShortToast(form.id ? localeCopy.copy_c0182529aa : localeCopy.copy_e06667ae8f);
          this.startCreateAuditTemplate();
          this.loadAuditFlowTemplates();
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
              showShortToast(localeCopy.copy_efc8493bdc);
              that.loadAuditFlowTemplates();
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

    async loadStamps() {
      const request = orgSession.beginRequest(this, 'auditStamps');
      this.setLoading('auditStamps', true);
      try {
        const res = await this.callCloud('listStamps', {});
        if (!orgSession.isRequestCurrent(this, request)) return;
        if (res.status === 'success') {
          this.setData({ stamps: (res.stamps || []).map(stamp => Object.assign({}, stamp, {
            hasAssignedPeople: Array.isArray(stamp.assignedPeople),
            assignedPeopleRows: (stamp.assignedPeople || []).map(person => ({
              name: person.name, assignmentId: person.assignmentId,
              positionNotice: person.available === false ? [person.assignmentLabel, stampCopy.inactive].filter(Boolean).join(' · ') : '',
              positions: [{ label: person.assignmentLabel }]
            })),
            authorizationText: Array.isArray(stamp.assignedPeople) ? stampCopy.count(stamp.assignedPeople.filter(person => person.available).length) : ''
          })), stampLoadError: '' });
        } else {
          this.setData({ stampLoadError: res.message || stampCopy.loadingFailed });
        }
      } catch (e) {
        if (!orgSession.isRequestCurrent(this, request) || (e && e.silent)) return;
        this.setData({ stampLoadError: getErrorText(e, stampCopy.loadingFailed) });
      } finally {
        if (orgSession.isRequestCurrent(this, request)) this.setLoading('auditStamps', false);
      }
    },

    startCreateStamp() {
      this._stampImageData = '';
      this.setData({ stampForm: { id: '', name: '', imageData: '' }, stampFormError: '', stampImagePreview: '' });
    },

    editStamp(e) {
      const id = e.currentTarget.dataset.id;
      const stamp = this.data.stamps.find(function (s) { return s.id === id; });
      if (!stamp) return;
      this._stampImageData = stamp.imageData || '';
      this.setData({ stampForm: { id: stamp.id, name: stamp.name, imageData: '' }, stampFormError: '', stampImagePreview: stamp.imageData || '' });
    },

    onStampFieldInput(e) {
      const field = e.currentTarget.dataset.field;
      this.setData({ ['stampForm.' + field]: e.detail.value });
    },

    chooseStampImage() {
      inputFile({ type: 'image',
        count: 1,
        // 印章必须保留 PNG 透明通道：微信压缩会把透明 PNG 重新编码成白底 JPEG，只能用原图。
        sizeType: ['original'],
        sourceType: ['album', 'camera'],
        success: (res) => {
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
          this.readStampImage(tempFilePath, true);
        }
      });
    },

    // 按真实字节读取印章图片；allowConvert 为真时，对无法直接识别的格式再转码重试一次。
    readStampImage(tempFilePath, allowConvert) {
      wx.getFileSystemManager().readFile({
        filePath: tempFilePath,
        encoding: 'base64',
        success: (fileRes) => {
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
            this.convertStampImage(tempFilePath);
            return;
          }
          this.showStampImageError('unsupported');
        },
        fail: () => {
          this.showStampImageError('read_failed');
        }
      });
    },

    convertStampImage(tempFilePath) {
      wx.compressImage({
        src: tempFilePath,
        quality: 92,
        success: (res) => {
          const convertedPath = res && res.tempFilePath;
          if (!convertedPath) {
            this.showStampImageError('unsupported');
            return;
          }
          this.readStampImage(convertedPath, false);
        },
        fail: () => {
          this.showStampImageError('unsupported');
        }
      });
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
      if (this.data.loadingMap.saveStamp || this.data.stampLoadError || this.data.stampImageReading) return;
      const request = orgSession.beginRequest(this, 'auditStampSave');
      const form = this.data.stampForm;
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
          showShortToast(form.id ? localeCopy.copy_161855b67c : localeCopy.copy_8e51c9c0df);
          this.startCreateStamp();
          await this.loadStamps();
          if (!orgSession.isRequestCurrent(this, request)) return;
          if (!form.id && res.id) this.openStampGrants({ currentTarget: { dataset: { id: res.id } } });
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
              showShortToast(localeCopy.copy_a5d4679cf0);
              that.loadStamps();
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
        else showShortToast(governanceCopy.deleted);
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
      this.setLoading('auditSubmissions', true);
      try {
        const filters = this.data.auditSubmissionFilters;
        const res = await this.callCloud('listAllAuditSubmissions', {
          status: filters.status || '',
          limit: 50,
          offset: 0
        });
        if (!orgSession.isRequestCurrent(this, request)) return;
        if (res.status !== 'success' || !Array.isArray(res.submissions)) throw createResultError(res, feedbackCopy.readFailed);
        this.setData({ auditSubmissions: res.submissions.map((item) => Object.assign({}, item, {
          createdAtText: formatAuditTime(item.createdAt, item.createdAtReviewStatus)
        })) });
      } catch (e) {
        if (!orgSession.isRequestCurrent(this, request) || (e && e.silent)) return;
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
      const submissionId = e.currentTarget.dataset.id;
      this.setLoading('auditProgress', true);
      try {
        const res = await this.callCloud('getAuditProgress', { submissionId: submissionId });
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
        showShortToast(getErrorText(e, localeCopy.copy_e52119b17e));
      } finally {
        this.setLoading('auditProgress', false);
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

    async loadVerificationPermissions() {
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
        showShortToast(getErrorText(e, feedbackCopy.readFailed));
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
          showShortToast(localeCopy.copy_31f5d1514b);
          this.setData({ verificationGrantHrId: '', verificationGrantHrName: '' });
          this.loadVerificationPermissions();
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
              showShortToast(localeCopy.copy_c2eabcfd63);
              that.loadVerificationPermissions();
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
      this.setData({ verificationInputNumber: e.detail.value });
    },

    onVerificationInputId(e) {
      this.setData({ verificationInputId: e.detail.value });
    },

    chooseVerifyFile() {
      const that = this;
      const request = orgSession.beginRequest(this, 'verificationFileRead');
      inputFile({
        count: 1,
        type: 'all',
        success: function(res) {
          if (!orgSession.isRequestCurrent(that, request)) return;
          const file = res.tempFiles[0];
          if (!file || file.size > 10 * 1024 * 1024) {
            showShortToast(require('../../../../../locales/zh-CN/signingEvidence').fileTooLarge);
            return;
          }
          // 文件字节直接交给服务端验证，不用哈希查询代替上传验真。
          wx.getFileSystemManager().readFile({
            filePath: file.path,
            encoding: 'base64',
            success: function(readRes) {
              if (!orgSession.isRequestCurrent(that, request)) return;
              that.setData({
                verificationFilePath: file.path,
                verificationFileName: file.name,
                verificationFileBase64: readRes.data,
                verificationFileSize: file.size,
                verificationResult: null
              });
            },
            fail: function() {
              if (!orgSession.isRequestCurrent(that, request)) return;
              showShortToast(localeCopy.copy_03d69a9d28);
            }
          });
        }
      });
    },

    onVerificationModeChange(e) {
      const modes = ['number', 'file'];
      this.setData({ verificationMode: modes[e.detail.value] || 'number', verificationResult: null });
    },

    async verifySubmissionChain() {
      if (this.data.authorizationEnforced && !this.data.actionCapabilities['audit.verification.verify']) return showActionIssue('forbidden');
      const request = orgSession.beginRequest(this, 'auditVerificationChain');
      const params = {};
      const mode = this.data.verificationMode || 'number';

      if (mode === 'number') {
        const number = this.data.verificationInputNumber;
        if (!number) { showShortToast(localeCopy.copy_93eb240494); return; }
        params.submissionNumber = number;
      } else if (mode === 'file') {
        const fileB64 = this.data.verificationFileBase64;
        if (!fileB64) { showShortToast(localeCopy.copy_cbf65b3559); return; }
        params.fileBase64 = fileB64;
      }

      this.setLoading('verifyChain', true);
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
      const submissionId = e.detail && e.detail.submissionId
        ? e.detail.submissionId
        : e.currentTarget.dataset.submissionId;
      const params = buildMatchVerificationParams(this.data.verificationResult, submissionId, this.data.verificationFileBase64);
      if (!params || params.submissionId === String(this.data.verificationResult && this.data.verificationResult.submissionId || '')) return;
      const request = orgSession.beginRequest(this, 'auditVerificationChain');
      this.setLoading('verifyChain', true);
      try {
        const res = await this.callCloud('verifySignatureChain', params);
        if (!orgSession.isRequestCurrent(this, request)) return;
        if (res.status === 'success') {
          this.setData({ verificationResult: presentVerificationResponse(res) });
        } else {
          showShortToast(res.message || localeCopy.copy_b791913c7a);
        }
      } catch (error) {
        if (!orgSession.isRequestCurrent(this, request)) return;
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
