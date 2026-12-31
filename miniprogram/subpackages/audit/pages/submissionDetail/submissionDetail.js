const { pageKeyboardBehavior } = require('../../../../utils/pageKeyboard');
const appToast = require('../../../../utils/appToast');
const { readSignatureTemplates } = require('../../utils/signatureTemplates');
const showActionIssue = require('../../package-resources/utils/actionFeedback');
const feedbackCopy = require('../../../../locales/zh-CN/requestFeedback');
const { inputFile } = require('../../package-resources/utils/fileIO');
const signingAssets = require('../../../../utils/auditSigningAssets');
const inkHistory = require('../../../../utils/auditInk');
const localeCopy = require('../../package-resources/locales/zh-CN/generated/subpackages/audit/pages/submissionDetail/submissionDetail');
const mySubmissionsCopy = require('../../package-resources/locales/zh-CN/generated/subpackages/audit/pages/mySubmissions/mySubmissions');
const { callFunction, createRequestId, getErrorText, showShortToast, formatAuditTime, formatAuditDetailTime } = require('../../../../utils/api');
const { openAuditFile } = require('../../package-resources/utils/filePreview');
const orgSession = require('../../../../utils/orgSession');
const authContext = require('../../../../utils/authContext');
const { navigateToTrustedRoute, reLaunchTrustedRoute } = require('../../../../utils/trustedNavigation');
const { dialogKeyboardBehavior } = require('../../../../utils/dialogKeyboard');
const workContextView = require('../../utils/workContextView');
const pickerModel = require('../../package-resources/components/personnel-picker/personnelPickerModel');
const { calculateWorkflowProgress, currentWorkflowSteps } = require('../../utils/workflowProgress');
const signingDrafts = require('../../../../utils/auditSigningDrafts');
const signingCopy = require('../../package-resources/locales/zh-CN/auditSigning');
const directApprovalCopy = require('../../package-resources/locales/zh-CN/approvalDirect');
const { auditUploadReady, classifyAuditCreateResult, presentAuditSubmitter, presentAuditStep, groupAuditRounds, isRevisionDraft, materialsOfAuditDraft, auditMaterialInput, directAuditStampChoices, missingAuditMaterial, reviewRejectedDecision, reviewedStepTitle } = require('../../utils/auditStepView');
const { buildConditions } = require('../../package-resources/utils/auditConditionView');
const conditionCopy = require('../../package-resources/locales/zh-CN/auditConditions');

const { getNavigationBarMetrics } = require('../../../../utils/navigationBarMetrics');
const AUDIT_ALLOWED_MIMES = ['image/png', 'image/jpeg', 'image/webp', 'application/pdf'];
const AUDIT_MAX_FILE_SIZE = 10 * 1024 * 1024;

function normalizeApprovalActionTypeForView(value) {
  return value === 'stamp' ? 'estamp' : (value || 'pass');
}

function flowText(value) {
  return typeof value === 'string' ? value.trim() : '';
}

// 只把摘要之外、实际能显示的记录作为详情。缺失提示和办理按钮本身不算详情。
function prepareFlowNode(node) {
  if (node.type === 'separator') return;
  node.roundText = Number(node.round) > 0 ? localeCopy.roundNumber(node.round) : '';
  node.operatorName = flowText(node.operatorName);
  if (node.operatorName === signingCopy.actorUnknown) node.operatorName = '';
  node.comment = flowText(node.comment);
  if (node.type === 'lifecycle') {
    node.flowNodeClass = 'flow-node-lifecycle';
    const label = (node.operatorAssignmentView || {}).assignmentLabel;
    const submitted = node.event === 'submit' || node.event === 'resubmit';
    const formatOperator = submitted ? localeCopy.submittedWithAssignment : localeCopy.handledWithAssignment;
    node.operatorAssignmentText = label ? formatOperator(label)
      : submitted ? localeCopy.submissionRoleMissing : localeCopy.legacyAssignmentSnapshotUnavailable;
    node.hasDetails = Boolean(node.operatorName || node.comment || label);
    return;
  }
  node.stepText = node.stepName || (Number(node.sortOrder) > 0 ? localeCopy.stepNumber(node.sortOrder) : '');
  const label = node.processedAssignmentView.assignmentLabel;
  node.processedAssignmentText = label ? localeCopy.processedWithAssignment(label) : localeCopy.approvalRoleMissing;
  node.rejectionReason = node.flowIcon === 'cross' ? flowText(node.rejectionReason) : '';
  node.hasDetails = Boolean((node.flowIcon === 'check' || node.flowIcon === 'cross')
    && (label || (node.directApproval && node.originalApproversText)
      || (node.flowIcon === 'check' && node.comment) || node.rejectionReason));
}

function normalizeApprovalStepForView(step, index) {
  const conditionView = buildConditions(step, conditionCopy);
  return Object.assign({}, step || {}, {
    actionType: normalizeApprovalActionTypeForView(step && step.actionType),
    stepText: step && step.name || localeCopy.stepNumber(Number(step && (step.sortOrder || step.stepIndex)) || index + 1),
    conditionView,
    approverDesc: conditionView.summary
  });
}

// 只改附件或步骤时主表时间可能不变。按服务端记录和顺序号比较，忽略返回数组的排列。
function sameSubmissionRows(previous, current) {
  if (previous.length !== current.length) return false;
  const order = new Map(previous.map(row => [row.id, row.sortOrder]));
  return current.every(row => order.has(row.id) && order.get(row.id) === row.sortOrder);
}

function emptyGroupOptions() {
  return [{ id: '', name: localeCopy.copy_ec3b03ecc7 }];
}

function changeIdentityDepartment(page, field, index) {
  const data = page.data;
  if (data[field + 'DeptIndex'] === index) return;
  const department = data.identityPickerDeptOptions[index];
  const groups = department && department.id ? data.allWorkGroups
    .filter(group => group.id && group.name && group.departmentId === department.id)
    .map(group => ({ id: group.id, name: group.name }))
    .sort((left, right) => left.name.localeCompare(right.name, 'zh-CN')) : [];
  page.setData({
    [field + 'DeptIndex']: index,
    [field + 'WgIndex']: 0,
    [field + 'WgOptions']: emptyGroupOptions().concat(groups)
  });
}

function identityScope(data, field) {
  const scopeType = data.identityPickerScopeValues[data[field + 'ScopeIndex']] || 'all';
  const scope = { scopeType, scopeDepartmentId: '', scopeDepartmentName: '', scopeWorkGroupId: '', scopeWorkGroupName: '' };
  if (scopeType !== 'specific_department' && scopeType !== 'specific_work_group') return scope;
  const departmentIndex = data[field + 'DeptIndex'];
  const department = data.identityPickerDeptOptions[departmentIndex];
  if (!department || !department.id || !data.allDepartments.some(item => item.id === department.id)) {
    showShortToast(departmentIndex ? localeCopy.copy_9f09d6a2b3 : localeCopy.copy_eada426deb);
    return null;
  }
  scope.scopeDepartmentId = department.id;
  scope.scopeDepartmentName = department.name;
  if (scopeType !== 'specific_work_group') return scope;
  const groupIndex = data[field + 'WgIndex'];
  const selected = data[field + 'WgOptions'][groupIndex];
  const group = selected && selected.id && data.allWorkGroups.find(item => item.id === selected.id && item.departmentId === department.id);
  if (!group) {
    showShortToast(groupIndex ? localeCopy.copy_c4f6a0088b : localeCopy.copy_ec3b03ecc7);
    return null;
  }
  scope.scopeWorkGroupId = group.id;
  scope.scopeWorkGroupName = group.name;
  return scope;
}

const previewActions = {
  pass: localeCopy.copy_c9695bb971,
  sign: localeCopy.copy_49cbf30d6b,
  estamp: localeCopy.copy_7e6630535d,
  both: localeCopy.copy_a63d02480e,
  either: signingCopy.either
};

// 预览只展示接口已确认的人员和条件。缺失的维度不能解释为不限制。
function previewConditions(source) {
  const view = buildConditions(source, conditionCopy);
  view.preview = true;
  view.hint = view.groups.length > 1 ? conditionCopy.approvalAnyGroup : '';
  view.groups.forEach((group, index) => {
    const fact = source.conditionFacts[index];
    if (!fact) return;
    if (fact.conditionType === 'person' && Array.isArray(fact.personNames)) {
      const people = fact.personNames.filter(name => typeof name === 'string' && name.trim());
      if (!people.length) return;
      const byRole = fact.personKind === 'assignment';
      group.text = people.length > 1
        ? (byRole ? conditionCopy.approvalAnyAssignment : conditionCopy.approvalAnyPerson)
        : (byRole ? localeCopy.copy_759682a69b : localeCopy.copy_e31ec452dd);
      group.people = people;
      group.roleTags = fact.roleTags || [];
      group.assignmentLabel = fact.assignmentLabel || '';
    } else if (fact.conditionType === 'identity_scope') {
      const limited = group.rows.filter(row => row.key === 'nature'
        ? fact.natureIds != null : fact[row.key + 'Scope'] !== 'all');
      if (limited.length) group.rows = limited;
      group.text = limited.length > 1 ? conditionCopy.approvalSameRole : '';
      for (const row of group.rows) {
        if (row.key !== 'nature' && fact[row.key + 'Scope'] !== 'specific') continue;
        const names = fact[row.key + 'Names'];
        if (Array.isArray(names)) row.names = names.filter(name => typeof name === 'string' && name.trim());
        if (row.names && row.names.length > 1) view.valuesHint = conditionCopy.approvalSpecificValuesHint;
      }
    }
  });
  return view;
}

function selectedAssignmentPreview(first) {
  if (!first || !first.assignmentIds.length) return null;
  const assignmentViews = first.assignmentViews.map(view => ({
    assignmentId: view.assignmentId, name: view.name,
    roleTags: view.roleTags && view.roleTags.length ? view.roleTags : [{
      kind: view.assignmentLabel ? 'role' : 'warning',
      text: view.assignmentLabel || localeCopy.assignmentLabelUnavailable
    }]
  }));
  return {
    title: first.assignmentIds.length > 1 ? conditionCopy.approvalAnyAssignment : localeCopy.copy_759682a69b,
    count: first.assignmentIds.length, assignmentViews, personHrNames: first.personHrNames,
    missingRoles: assignmentViews.length !== first.assignmentIds.length
  };
}

function numberPreviewSteps(steps, first) {
  let showedValuesHint = false;
  return steps.map((step, index) => {
    const stepText = localeCopy.stepNumber(Number(step.stepIndex) || index + 1);
    const kind = normalizeApprovalActionTypeForView(step.actionType);
    const actionLabel = Object.prototype.hasOwnProperty.call(previewActions, kind) ? previewActions[kind] : '';
    const conditionView = step.conditionView || previewConditions(step);
    // 微信循环行需要直接依赖该行的显示值，避免指定后仍显示上一批模板条件。
    const selection = step.stepIndex === 1 && step.allowApproverDesignation ? selectedAssignmentPreview(first) : null;
    const showValuesHint = Boolean(!selection && conditionView.valuesHint && !showedValuesHint);
    if (showValuesHint) showedValuesHint = true;
    const autoName = step.approverHrName && step.approverHrName + localeCopy.copy_c9695bb971;
    const previewName = step.name && step.name !== stepText && step.name !== autoName ? step.name : '';
    return { ...step, stepText, previewName, actionLabel, conditionView, showValuesHint, selection };
  });
}

function readOnlyRevision(steps) {
  const rows = numberPreviewSteps(steps.map(step => ({
    name: step.stepName || step.name, actionType: step.actionType, conditionView: previewConditions(step)
  })));
  return { steps: rows, count: localeCopy.stepCount(rows.length) };
}

function decorateAdHocSteps(steps) {
  return numberPreviewSteps(steps.map(step => {
    if (step.conditionView) return step;
    let fact;
    if (step.approverType === 'specific_person') {
      fact = {
        conditionType: 'person', personKind: 'assignment', personNames: [step.approverHrName],
        roleTags: step.roleTags, assignmentLabel: step.approverAssignmentLabel,
        unresolved: !step.approverHrName || !step.approverAssignmentLabel
      };
    } else {
      const scope = step.scopeType;
      const departmentScope = scope === 'all' ? 'all' : (scope === 'same_department' || scope === 'same_work_group' ? 'own' : (scope === 'specific_department' || scope === 'specific_work_group' ? 'specific' : ''));
      const workGroupScope = scope === 'same_work_group' ? 'own' : (scope === 'specific_work_group' ? 'specific' : (departmentScope ? 'all' : ''));
      fact = {
        conditionType: 'identity_scope', identityScope: 'specific', identityNames: step.approverIdentityName ? [step.approverIdentityName] : [],
        departmentScope, departmentNames: step.scopeDepartmentName ? [step.scopeDepartmentName] : [],
        workGroupScope, workGroupNames: step.scopeWorkGroupName ? [step.scopeWorkGroupName] : [],
        unresolved: !step.approverIdentityName || !departmentScope || (departmentScope === 'specific' && !step.scopeDepartmentName) || (workGroupScope === 'specific' && !step.scopeWorkGroupName)
      };
    }
    return { ...step, conditionView: previewConditions({ conditionFacts: [fact] }) };
  }));
}

// 只从提交人原始快照取岗位。重提后不能拿后一次的岗位解释首次提交。
function submitterRoleTags(submitter, assignment, submission, events) {
  const snapshot = submitter.snapshot;
  if (!snapshot || typeof snapshot !== 'object' || !assignment.assignmentId) return [];
  const first = (events || []).find(event => event.eventType === 'submit');
  const fromEvent = first && first.operatorContextSnapshot === snapshot;
  const assignmentId = fromEvent ? first.operatorAssignmentId : submission.submittedAssignmentId;
  const personId = fromEvent ? first.operatorPersonId : submission.submittedPersonId;
  if (assignmentId !== assignment.assignmentId
    || (personId && submitter.personId && personId !== submitter.personId)
    || (snapshot.personId && (personId || submitter.personId) && snapshot.personId !== (personId || submitter.personId))) return [];
  const fields = [assignment.identityCategory, assignment.department, assignment.workGroup];
  if ([snapshot.identityCategoryName, snapshot.identityCategory, snapshot.identity].some(value => value && value !== assignment.identityCategory)
    || [snapshot.departmentName, snapshot.department].some(value => value && value !== assignment.department)
    || [snapshot.workGroupName, snapshot.workGroup].some(value => value && value !== assignment.workGroup)) return [];
  if (fields.some(value => !value || value.trim() !== value) || fields.join(' · ') !== snapshot.assignmentLabel) return [];
  const tags = pickerModel.roleTags({
    identityCategoryName: assignment.identityCategory, departmentName: assignment.department, workGroupName: assignment.workGroup
  });
  if (!tags.some(tag => tag.kind === 'workGroup' && tag.text === assignment.workGroup)) return [];
  return [{ kind: 'identity', text: localeCopy.submittedWithAssignment(assignment.identityCategory) },
    ...tags.filter(tag => tag.kind !== 'identity')];
}

function uncertainAuditWrite(result) {
  const status = result && result.status;
  const http = Number(result && result.statusCode);
  return http >= 500 || http === 408 || (!status && !(http >= 400 && http < 500))
    || ['error', 'network_failed', 'request_in_progress', 'unrecognized_response'].includes(status);
}

Page({
  // 顶栏高度：顶栏自绘后 100vh 是整屏高度，横竖屏切换要重算页面容器的补偿高度。
  applyNavigationBarMetrics() {
    this.setData({ navTopPx: getNavigationBarMetrics().totalHeight });
  },

  onResize() {
    this.applyNavigationBarMetrics();
  },

  behaviors: [require('../../../../utils/operationEvents').use('addPlacementCopy addSignatureForFile addStampForFile cancelEdit checkMySubmissions chooseFile chooseImage closeAdHocStepEditor closeApproval closeEditStepEditor closePlacement closeSigSourcePicker closeStampPicker confirmAdHocStep confirmApproval confirmApprovalDirect confirmEditIdentityStep confirmPlacement directSignForFile discardConflictDraft editChooseFile editChooseImage enterEditMode goWorkContextSwitch loadAvailableStamps loadDetail loadFlowTemplates loadMySignatures nudgePlacementRotation onAdHocActionTypeChange onCreateModeChange onEditActionTypeChange onEditIdentityDeptChange onEditIdentityIdentChange onEditIdentityScopeChange onEditIdentityWgChange onEditPersonPickerActionTypeChange onEditTypeChange onIdentityDeptChange onIdentityIdentChange onIdentityScopeChange onIdentityWgChange onLoad onOpenNewSignaturePad onPersonPickerActionTypeChange onPlacementItemTap onPlacementPageChange onPlacementRotationChange onPlacementSizeChange onPlacementTap onSelectSavedSignature onStampSelect onTemplateSelect openAdHocStepEditor openApprove openDesignateNextPersonPicker openEditPersonPicker openEditStepEditor openPersonPicker openPlacement openReject openTemplateStepPersonPicker previewFile removeAdHocStep removeDesignatedNextPerson removeEditFile removeEditNewFile removeEditStep removePendingSign removeTemplateStepOverridePerson removeUploadedFile resetPlacementTransform resubmit saveEdit selectDirectApprovalStep submitAudit submitDirectApproval toggleFlowNode toggleFlowRound withdraw'), dialogKeyboardBehavior, pageKeyboardBehavior],
  data: {
    navigationTitle: localeCopy.navigationTitle,
    navTopPx: 0,
    localeCopy,
    signingCopy, directApprovalCopy, signingReadFailed: false, pendingActionRead: false,
    directSteps: [], directMaterialSteps: [], directStepId: '', directApprovalNotice: '', directApproving: false,
    stampLoading: false, stampNotice: '', stampImageBusy: false,
    showWithdrawnHistory: false,
    // 弹窗标志位清单：页面卸载时统一复位，避免页面被 page-meta 的 overflow:hidden 锁住。
    dialogLockKeys: [
      'adHocStepEditorVisible',
      'editStepEditorVisible',
      'editPersonPickerVisible',
      'stampPickerVisible',
      'placementVisible',
      'approvalVisible',
      'sigSourcePickerVisible',
      'signaturePadVisible',
      'personPickerVisible'
    ],
    submissionId: '',
    action: '', // 'create' or 'view'
    submission: null,
    detailReadError: '',
    steps: [],  // kept for backward compat; prefer flowTimeline
    flowTimeline: [],
    flowRounds: [],
    files: [],
    signatures: [],
    loading: false,
    flowProgressPercent: 0,
    flowProgressText: localeCopy.copy_cbacf49da2,

    // Create mode
    createResultUnknown: false,
    mySubmissionsLabel: mySubmissionsCopy.copy_fb0dc97a1d,
    createMode: 'template', // 'template' or 'ad_hoc'
    flowTemplates: [],
    flowTemplatesState: 'idle',
    templatePreviewLoading: false,
    selectedTemplateId: '',
    createTitle: '',
    createDesc: '',
    uploadedFiles: [], // { fileId, fileName, mimeType, fileSize, fileHash, tmpPath }
    adHocSteps: [],
    adHocStepCountText: localeCopy.stepCount(0),
    editStepCountText: localeCopy.stepCount(0),
    templatePreviewStepCountText: localeCopy.stepCount(0),
    adHocStepForm: { name: '', approverType: 'identity', approverIdentityId: '', approverIdentityName: '', approverHrId: '', approverHrName: '', actionType: 'pass', scopeType: 'all', scopeDepartmentId: '', scopeDepartmentName: '', scopeWorkGroupId: '', scopeWorkGroupName: '' },
    adHocStepEditorVisible: false,

    // Reference data for approver picker
    allDepartments: [],
    allIdentities: [],
    allWorkGroups: [],
    allHrPersons: [],

    // Approver picker — identity mode
    identityPickerScopeIndex: 0,
    identityPickerScopeOptions: [localeCopy.copy_76d431a4dc, localeCopy.copy_4cecd19152, localeCopy.copy_b3cdc001ce, localeCopy.copy_17f5307ade, localeCopy.copy_5c499d7608],
    identityPickerScopeValues: ['all', 'same_department', 'same_work_group', 'specific_department', 'specific_work_group'],
    identityPickerDeptIndex: 0,
    identityPickerDeptOptions: [{ id: '', name: localeCopy.copy_eada426deb }],
    identityPickerWgIndex: 0,
    identityPickerWgOptions: emptyGroupOptions(),
    identityPickerIdentIndex: 0,
    identityPickerIdentOptions: [localeCopy.copy_d1856227b6],

    // Template step preview (for overrides)
    templatePreviewSteps: [],
    templateStepOverrides: [],    // [{ stepIndex, personHrIds: [], assignmentIds: [], assignmentViews: [] }]
    templateOverrideStepIndex: -1, // which step index is being edited in person picker

    // Approver picker — person mode (multi-select)
    personPickerVisible: false,
    personPickerDept: localeCopy.copy_31d4595959,
    personPickerIdent: localeCopy.copy_31d4595959,
    personPickerWg: localeCopy.copy_31d4595959,
    personPickerDeptOpts: [localeCopy.copy_31d4595959],
    personPickerIdentOpts: [localeCopy.copy_31d4595959],
    personPickerWgOpts: [localeCopy.copy_31d4595959],
    personPickerKeyword: '',
    personPickerCandidates: [],
    personPickerSelectedIds: [],
    personPickerSelectedList: [],
    personPickerStepActionType: 'sign',
    personPickerMode: '',  // '' | 'designateNext'
    personPickerEligibleList: [],  // API-loaded eligible approvers for current step
    personPickerLoading: false,

    // Edit mode (for editable submissions)
    editMode: false,
    editConflict: null,
    latestRevision: null,
    hasSavedRevision: false,
    editTitle: '',
    editDesc: '',
    editType: '',        // 'template' or 'ad_hoc'
    editTemplateId: '',
    editSteps: [],       // for ad_hoc type
    editFiles: [],       // current files (display)
    editNewFiles: [],    // newly uploaded files
    editStepEditorVisible: false,
    editStepForm: { name: '', approverType: 'identity', approverIdentityId: '', approverIdentityName: '', approverHrId: '', approverHrName: '', actionType: 'pass', scopeType: 'all', scopeDepartmentId: '', scopeDepartmentName: '', scopeWorkGroupId: '', scopeWorkGroupName: '' },
    editIdentityPickerScopeIndex: 0,
    editIdentityPickerDeptIndex: 0,
    editIdentityPickerWgIndex: 0,
    editIdentityPickerWgOptions: emptyGroupOptions(),
    editIdentityPickerIdentIndex: 0,
    editPersonPickerVisible: false,
    editPersonPickerDept: localeCopy.copy_31d4595959,
    editPersonPickerIdent: localeCopy.copy_31d4595959,
    editPersonPickerWg: localeCopy.copy_31d4595959,
    editPersonPickerKeyword: '',
    editPersonPickerCandidates: [],
    editPersonPickerSelectedIds: [],
    editPersonPickerSelectedList: [],
    editPersonPickerStepActionType: 'pass',
    editPersonPickerLoading: false,
    editUploading: false,

    // Approval mode
    approvalVisible: false,
    approvalStepId: '',
    approvalAction: '', // 'approve' or 'reject'
    approvalComment: '',
    rejectionReason: '',
    signaturePadVisible: false,
    currentSignatureFileId: '',
    pendingSignatures: [], // signatures to submit with approval

    // Inline approval card
    activeApprovalStepId: '',
    activeApprovalStep: null,
    designatedNextPersons: [], // [{id, name}] for next-step designation
    nextStepInfo: null,        // {sortOrder, approverDesc} of next step
    approvalWarning: '',       // warning text for incomplete sign+stamp

    // Stamp picker
    stampPickerVisible: false,
    availableStamps: [],
    stampPickFileId: '',
    stampPickFileName: '',

    // Signature source picker (saved sigs + new drawing + save option)
    sigSourcePickerVisible: false,
    sigSourceFileId: '',
    sigSourceFileName: '',
    mySignatures: [],
    sigSourceLoading: false,
    sigSourceError: '',

    // Placement / File Preview popup (positioning sig/stamp on file)
    placementVisible: false,
    placementType: '',        // 'signature' or 'stamp'
    placementFileName: '',
    placementFileImage: '',   // base64 image data for preview (with data URI prefix)
    placementItems: [],       // all sigs/stamps on the current file
    placementActiveIdx: -1,   // index of the item being repositioned
    placementPreviewX: -1,    // preview crosshair X (0-1)
    placementPreviewY: -1,    // preview crosshair Y (0-1)
    placementFileId: '',
    placementFileMime: '',       // mime type of the file being previewed
    placementTotalPages: 1,      // total pages (for PDFs)
    placementCurrentPage: 1,     // current page being shown
    placementPageText: localeCopy.pageNumber(1),
    placementPagePosition: localeCopy.pagePositionUnknown,
    placementPageFactsKnown: false,
    placementLoading: false,     // loading page preview
    placementPosText: '',        // formatted position text for display
    placementCanvasMaxHeight: 300, // computed max canvas height in px
    placementSize: 100,          // selected signature/stamp size percentage
    placementRotation: 0,        // selected signature/stamp rotation degrees
    placementAutoOpened: false,  // true = placement was auto-opened for a new sig; cancel removes it

    // User role flags
    userIsSubmitter: false,
    userIsApprover: false,
    // 只有当前待处理步骤确实由当前岗位负责时才显示通过/驳回入口；
    // userIsApprover 代表"参与过这条申请"，不能用来决定审批入口。
    canApproveCurrentStep: false,
    canUpdateSubmission: false,
    canWithdrawSubmission: false,
    userIsAdmin: false,
    activeWorkContext: null,
    hasActiveAssignment: false,

    // Flow node expansion
    expandedNodeKey: '',

    // Uploading
    uploading: false
  },

  // Empty handler for catchtap to prevent event bubbling through popups
  noop() {},
  toggleFlowRound(event) {
    const index = Number(event.currentTarget.dataset.index);
    const group = this.data.flowRounds[index];
    if (group && group.hasDetails) this.setData({ ['flowRounds[' + index + '].expanded']: !group.expanded });
  },

  refreshActiveWorkContext() {
    const snapshot = orgSession.getSnapshot();
    const profile = authContext.getRuntimeProfile(snapshot.role) || {};
    const current = workContextView.normalizeCurrentWorkContext(
      authContext.getWorkContexts(),
      authContext.getSelection(),
      profile
    );
    this.setData({
      activeWorkContext: current,
      hasActiveAssignment: current.hasAssignment
    });
    return current;
  },

  goWorkContextSwitch() {
    navigateToTrustedRoute('/subpackages/org/pages/identitySwitch/identitySwitch');
  },

  showWorkContextGuide(message) {
    const that = this;
    appToast.showModal({
      title: localeCopy.workContextRequiredTitle,
      content: message || localeCopy.workContextRequiredDescription,
      confirmText: localeCopy.switchWorkContext,
      cancelText: localeCopy.copy_06dbb49961,
      success(result) {
        if (result.confirm) that.goWorkContextSwitch();
      }
    });
  },

  ensureActiveAssignment() {
    const current = this.refreshActiveWorkContext();
    if (current.hasAssignment) return true;
    this.showWorkContextGuide(localeCopy.noAssignmentActionDescription);
    return false;
  },

  handleWorkContextFailure(result) {
    if (!workContextView.isContextFailure(result)) return false;
    this.showWorkContextGuide(localeCopy.workContextMismatchDescription);
    return true;
  },

  onLoad(options) {
    this.applyNavigationBarMetrics();
    this._pageActive = true;
    if (!orgSession.consume(this).snapshot.token) return;
    this.refreshActiveWorkContext();
    if (options.action === 'create') {
      this.setData({ action: 'create' });
      if (this.data.hasActiveAssignment) {
        this.loadFlowTemplates();
        this.loadReferenceData();
      }
    } else if (options.id) {
      this.setData({ submissionId: options.id, action: 'view' });
      this.loadDetail();
      this.loadReferenceData();  // Load dept/ident/wg opts for person picker filters
    }
  },

  onShow() {
    this.bindDialogKeyboard();
    this._pageActive = true;
    const organizationState = orgSession.consume(this);
    if (!organizationState.snapshot.token) return reLaunchTrustedRoute('/subpackages/main/pages/login/login');
    if (!organizationState.changed) {
      this.refreshActiveWorkContext();
      if (this._createdSubmissionId && this.data.action === 'create') return this.openCreatedDetail();
      if (this._pendingCreateFeedback) {
        const feedback = this._pendingCreateFeedback;
        this._pendingCreateFeedback = null;
        this.showCreateFeedback(feedback);
      }
      if (this.data.createResultUnknown) return;
      if (this._pendingDetailOpened) {
        const opened = this._pendingDetailOpened;
        this._pendingDetailOpened = null;
        opened();
      }
      if (this._retryReferenceData) this.loadReferenceData();
      this._resumeTemplateReads(false);
      if (this._signingDraft) this.restoreSigningMaterials();
      if (this._approvalReplay && !this.data.pendingActionRead) this.showApprovalReplay();
      return;
    }
    orgSession.invalidateRequests(this);
    showShortToast(localeCopy.copy_d86124b728);
    wx.navigateBack({ fail: () => wx.reLaunch({ url: '/subpackages/main/pages/portal/portal' }) });
  },

  onHide() {
    this.unbindDialogKeyboard();
    this._pageActive = false;
    // 隐藏时目录结果会被舍弃。关闭仍在读取的选择窗，原步骤及已指定岗位保留。
    if (this.data.sigSourcePickerVisible) this.closeSigSourcePicker();
    if (this.data.personPickerLoading) this.closePersonPicker();
    if (this.data.editPersonPickerLoading) this.closeEditPersonPicker();
    if (this._actionTimer) {
      clearTimeout(this._actionTimer);
      this._actionTimer = null;
    }
  },

  onUnload() {
    this.unbindDialogKeyboard();
    this.releaseDialogScrollLock();
    this._attachmentContents = null;
    this._pendingCreateFeedback = null;
    this._pendingDetailOpened = null;
    this._pageActive = false;
    orgSession.invalidateRequests(this);
    if (this._actionTimer) {
      clearTimeout(this._actionTimer);
      this._actionTimer = null;
    }
  },

  // ═══════════════════════════════════════════════
  // Reference Data Loading
  // ═══════════════════════════════════════════════

  async loadReferenceData() {
    this._retryReferenceData = false;
    const request = orgSession.beginRequest(this, 'auditReferenceData');
    try {
      const safeCall = promise => promise.catch(() => ({ status: 'error' }));
      const [deptRes, identRes, wgRes] = await Promise.all([
        safeCall(callFunction({ name: 'listDepartments', data: {} })),
        safeCall(callFunction({ name: 'listIdentities', data: {} })),
        safeCall(callFunction({ name: 'listWorkGroups', data: {} }))
      ]);
      if (!orgSession.isRequestCurrent(this, request)) return;
      if (this._pageActive === false) {
        this._retryReferenceData = true;
        return;
      }

      const departments = (deptRes.status === 'success' ? deptRes.departments : []) || [];
      const identities = (identRes.status === 'success' ? identRes.identities : []) || [];
      const workGroups = (wgRes.status === 'success' ? wgRes.workGroups : []) || [];

      const departmentOptions = departments.filter(item => item.id && item.name).map(item => ({ id: item.id, name: item.name }))
        .sort((a, b) => a.name.localeCompare(b.name, 'zh-CN'));
      const deptNames = [...new Set(departmentOptions.map(item => item.name))];
      const identNames = [...new Set(identities.map(i => i.name).filter(Boolean))];
      const wgNames = [...new Set(workGroups.map(w => w.name).filter(Boolean))]
        .sort((a, b) => a.localeCompare(b, 'zh-CN'));

      this.setData({
        allDepartments: departments,
        allIdentities: identities,
        allWorkGroups: workGroups,
        identityPickerDeptOptions: [{ id: '', name: localeCopy.copy_eada426deb }, ...departmentOptions],
        identityPickerDeptIndex: 0, identityPickerWgIndex: 0, identityPickerWgOptions: emptyGroupOptions(),
        editIdentityPickerDeptIndex: 0, editIdentityPickerWgIndex: 0, editIdentityPickerWgOptions: emptyGroupOptions(),
        // 与部门、职能组同步重置，避免旧下标在新目录中指向另一个身份。
        identityPickerIdentIndex: 0, editIdentityPickerIdentIndex: 0,
        identityPickerIdentOptions: [localeCopy.copy_d1856227b6, ...identNames],
        personPickerDeptOpts: [localeCopy.copy_31d4595959, ...deptNames],
        personPickerIdentOpts: [localeCopy.copy_31d4595959, ...identNames],
        personPickerWgOpts: [localeCopy.copy_31d4595959, ...wgNames]
      });
    } catch (e) {
      // Non-fatal; picker will just show fewer options
    }
  },

  onSystemTimezoneChanged() {
    if (!this._pageActive || this.data.action !== 'view' || !this.data.submissionId || this.data.loading) return;
    return this.loadDetail();
  },

  _normalizeApproverList(list) {
    const activeAssignmentId = this.data.activeWorkContext
      ? this.data.activeWorkContext.assignmentId
      : '';
    return (Array.isArray(list) ? list : []).map(function(person) {
      return workContextView.normalizeCandidate(person, activeAssignmentId);
    }).filter(function(person) { return person.id; });
  },

  _selectedAssignmentViews(persons, selectedAssignmentIds) {
    return workContextView.selectedAssignmentViews(
      persons,
      selectedAssignmentIds,
      localeCopy.assignmentLabelUnavailable
    );
  },

  _decorateAssignmentSelection(persons, selectedAssignmentIds) {
    return workContextView.decorateAssignmentSelection(persons, selectedAssignmentIds);
  },

  _updatePersonPickerOptions(list) {
    const persons = Array.isArray(list) ? list : [];
    const departments = persons.reduce(function(values, person) {
      return values.concat(person.eligibleDepartments || []);
    }, []);
    const identities = persons.reduce(function(values, person) {
      return values.concat(person.eligibleIdentityCategories || []);
    }, []);
    const workGroups = persons.reduce(function(values, person) {
      return values.concat(person.eligibleWorkGroups || []);
    }, []);
    const unique = values => [...new Set(values.filter(Boolean))].sort((a, b) => a.localeCompare(b, 'zh-CN'));
    this.setData({
      personPickerDeptOpts: [localeCopy.copy_31d4595959, ...unique(departments)],
      personPickerIdentOpts: [localeCopy.copy_31d4595959, ...unique(identities)],
      personPickerWgOpts: [localeCopy.copy_31d4595959, ...unique(workGroups)]
    });
  },

  // ═══════════════════════════════════════════════
  // Create Mode
  // ═══════════════════════════════════════════════

  // 只补读离开期间错过的结果。前台失败保留原提示，用户再点模板模式时才重试。
  _resumeTemplateReads(manual) {
    const d = this.data;
    if (!d.hasActiveAssignment || d.editConflict || this._pageActive === false) return;
    if (d.editMode ? d.editType !== 'template' : d.action !== 'create' || d.createMode !== 'template') return;
    const retry = task => task && (manual || task.hidden) && orgSession.isRequestCurrent(this, task.request);
    if (retry(this._retryFlowTemplates)) return this.loadFlowTemplates();
    const templateId = d.editMode ? d.editTemplateId : d.selectedTemplateId;
    if (templateId && retry(this._retryTemplatePreview) && this._retryTemplatePreview.templateId === templateId) {
      this.loadTemplatePreview(templateId, d.templateStepOverrides);
    }
  },

  async loadFlowTemplates() {
    if (this.data.flowTemplatesState === 'loading') return;
    this._retryFlowTemplates = null;
    const request = orgSession.beginRequest(this, 'availableTemplates');
    this.setData({ flowTemplatesState: 'loading' });
    const showTemplateLoadFailure = error => {
      this._retryFlowTemplates = { request, hidden: this._pageActive === false };
      this.setData({ flowTemplatesState: 'failed' });
      if (this._pageActive !== false) showShortToast(getErrorText(error, localeCopy.copy_fbc220bedd));
    };
    try {
      const res = await callFunction({ name: 'listAvailableFlowTemplates', data: {} });
      if (!orgSession.isRequestCurrent(this, request)) return;
      if (this._pageActive === false || res.status !== 'success' || !Array.isArray(res.templates)) return showTemplateLoadFailure(res);
      const flowTemplates = res.templates.map(item => Object.assign({}, item, { stepCountText: localeCopy.stepCount(item.stepCount || 0) }));
      const patch = { flowTemplates, flowTemplatesState: 'ready' };
      const savedId = this.data.editMode && this.data.editTemplateId;
      if (savedId && !flowTemplates.some(item => item.id === savedId)) {
        Object.assign(patch, { editTemplateId: '', templatePreviewSteps: [], templateStepOverrides: [] });
      }
      this.setData(patch);
      if (this.data.editMode && this.data.editType === 'template' && this.data.editTemplateId) {
        this.loadTemplatePreview(this.data.editTemplateId, this.data.templateStepOverrides);
      }
    } catch (e) {
      if (orgSession.isRequestCurrent(this, request)) showTemplateLoadFailure(e);
    }
  },

  onTemplateSelect(e) {
    const d = this.data;
    const id = e.currentTarget.dataset.id;
    if (d.loading || d.editConflict || d.flowTemplatesState !== 'ready' || !d.flowTemplates.some(item => item.id === id)) return;
    const key = d.editMode ? 'editTemplateId' : 'selectedTemplateId';
    if (d[key] === id && this._retryTemplatePreview) return this.loadTemplatePreview(id, d.templateStepOverrides);
    const newId = d[key] === id ? '' : id;
    this.setData({
      [key]: newId,
      templatePreviewLoading: false,
      templatePreviewSteps: [],
      templateStepOverrides: []
    });
    if (newId) {
      this.loadTemplatePreview(newId);
    }
  },

  // Load template steps preview for step-level person override
  async loadTemplatePreview(templateId, existingOverrides) {
    this._retryTemplatePreview = null;
    this.setData({ templatePreviewLoading: true, templatePreviewSteps: [] });
    const request = orgSession.beginRequest(this, 'templatePreview');
    const current = () => orgSession.isRequestCurrent(this, request)
      && templateId === (this.data.editMode ? this.data.editTemplateId : this.data.selectedTemplateId);
    const retry = error => {
      this._retryTemplatePreview = { request, templateId, hidden: this._pageActive === false };
      this.setData({ templatePreviewLoading: false, templatePreviewSteps: [] });
      if (this._pageActive !== false) showShortToast(getErrorText(error, localeCopy.copy_3a89b81529));
    };
    try {
      let res = await callFunction({ name: 'previewTemplateSteps', data: { templateId: templateId } });
      if (!current()) return;
      if (this._pageActive === false) return retry();
      if (res.status === 'success' && Array.isArray(res.steps) && res.steps.length) {
        const steps = res.steps.map((step, index) => ({
          stepIndex: Number(step.stepIndex || step.sortOrder) || index + 1,
          name: step.name,
          actionType: step.actionType,
          allowApproverDesignation: step.allowApproverDesignation === true,
          conditionView: previewConditions(step)
        }));
        // The submitter may only designate the first step when that step allows it.
        const previousOverrides = Array.isArray(existingOverrides) ? existingOverrides : [];
        let overrides = steps.filter(function(s) {
          return Number(s.stepIndex) === 1 && s.allowApproverDesignation === true;
        }).map(function(s) {
          const previous = previousOverrides.find(function(o) {
            return Number(o.stepIndex) === Number(s.stepIndex);
          });
          return {
            stepIndex: s.stepIndex,
            personHrIds: previous && Array.isArray(previous.personHrIds) ? previous.personHrIds.slice() : [],
            personHrNames: previous && Array.isArray(previous.personHrNames) ? previous.personHrNames.slice() : [],
            assignmentIds: previous && Array.isArray(previous.assignmentIds) ? previous.assignmentIds.slice() : [],
            assignmentViews: previous && Array.isArray(previous.assignmentViews) ? previous.assignmentViews.slice() : []
          };
        });
        this.setData({
          templatePreviewLoading: false,
          templatePreviewSteps: numberPreviewSteps(steps, overrides[0]),
          templatePreviewStepCountText: localeCopy.stepCount(steps.length),
          templateStepOverrides: overrides
        });
      } else {
        retry(res);
      }
    } catch (e) {
      if (current()) retry(e);
    }
  },

  // 只处理仍打开的这一轮选择。目录加载失败时关闭选择窗，保留原步骤的选人结果。
  async _loadEligibleApprovers(data, editing) {
    const request = orgSession.beginRequest(this, 'eligibleApprovers');
    this._approverRequest = request;
    const current = () => this._pageActive !== false && orgSession.isRequestCurrent(this, request)
      && (editing ? this.data.editPersonPickerVisible : this.data.personPickerVisible);
    let result;
    try {
      result = await callFunction({ name: 'listEligibleApprovers', data });
      if (!current()) return null;
      if (result && result.status === 'success' && Array.isArray(result.approvers)) {
        return this._normalizeApproverList(result.approvers);
      }
    } catch (error) {
      if (!current()) return null;
      result = error;
    }
    if (editing) this.closeEditPersonPicker();
    else this.closePersonPicker();
    if (!this.handleWorkContextFailure(result)) showShortToast(getErrorText(result, feedbackCopy.readFailed));
    return null;
  },

  // Open person picker for a specific template step override
  async openTemplateStepPersonPicker(e) {
    if (this.data.loading || this.data.editConflict || !this.ensureActiveAssignment()) return;
    let stepIndex = parseInt(e.currentTarget.dataset.stepIndex);
    let targetStep = (this.data.templatePreviewSteps || []).find(function(s) {
      return Number(s.stepIndex) === stepIndex;
    });
    const templateId = this.data.editMode ? this.data.editTemplateId : this.data.selectedTemplateId;
    if (stepIndex !== 1 || !templateId || !targetStep || targetStep.allowApproverDesignation !== true) {
      showShortToast(localeCopy.copy_2758c01952);
      return;
    }

    this.setData({
      personPickerVisible: true,
      personPickerLoading: true,
      personPickerEligibleList: [],
      personPickerMode: '',
      templateOverrideStepIndex: stepIndex,
      personPickerDept: localeCopy.copy_31d4595959,
      personPickerIdent: localeCopy.copy_31d4595959,
      personPickerWg: localeCopy.copy_31d4595959,
      personPickerKeyword: '',
      personPickerSelectedIds: [],
      personPickerSelectedList: [],
      personPickerStepActionType: 'pass'
    });

    // 原申请只适用于保存过的模板。切换模板时按新模板的第一步读取候选。
    const savedTemplate = this.data.editMode && this.data.submission.templateId === templateId;
    const eligibleList = await this._loadEligibleApprovers({
      templateId, stepIndex, editSubmissionId: savedTemplate ? this.data.submissionId : ''
    });
    if (!eligibleList) return;
    this._updatePersonPickerOptions(eligibleList);

    // 预填必须使用岗位 ID；人员 ID 只作为岗位归属校验的伴随字段。
    let entry = (this.data.templateStepOverrides || []).find(function(o) { return o.stepIndex === stepIndex; });
    let preSelectedIds = [];
    let preSelectedList = [];
    if (entry && entry.assignmentIds && entry.assignmentIds.length) {
      preSelectedIds = entry.assignmentIds.slice();
      preSelectedList = this._selectedAssignmentViews(eligibleList, preSelectedIds);
    }
    this.setData({
      personPickerEligibleList: eligibleList,
      personPickerLoading: false,
      personPickerVisible: true,
      personPickerMode: '',
      templateOverrideStepIndex: stepIndex,
      personPickerDept: localeCopy.copy_31d4595959,
      personPickerIdent: localeCopy.copy_31d4595959,
      personPickerWg: localeCopy.copy_31d4595959,
      personPickerKeyword: '',
      personPickerSelectedIds: preSelectedIds,
      personPickerSelectedList: preSelectedList,
      personPickerStepActionType: 'pass'
    });
    this.applyPersonPickerFilters();
  },

  // Confirm person picker for template step override
  confirmTemplateStepPersonPicker() {
    let selected = this.data.personPickerSelectedList;
    let stepIndex = this.data.templateOverrideStepIndex;
    if (stepIndex < 0) return;
    let overrides = [...this.data.templateStepOverrides];
    let entry = overrides.find(function(o) { return o.stepIndex === stepIndex; });
    if (!entry) {
      entry = { stepIndex: stepIndex, personHrIds: [], personHrNames: [], assignmentIds: [], assignmentViews: [] };
      overrides.push(entry);
    }
    entry.personHrIds = [...new Set(selected.map(function(p) { return p.id; }))];
    entry.personHrNames = selected.map(function(p) { return p.name; });
    entry.assignmentIds = selected.map(function(p) { return p.assignmentId; });
    entry.assignmentViews = selected.slice();
    this.setData({
      templateStepOverrides: overrides,
      templatePreviewSteps: numberPreviewSteps(this.data.templatePreviewSteps, overrides[0]),
      personPickerVisible: false,
      personPickerLoading: false,
      personPickerMode: '',
      templateOverrideStepIndex: -1
    });
  },

  // Remove a person from a template step override
  removeTemplateStepOverridePerson(e) {
    if (this.data.loading || this.data.editConflict) return;
    let stepIndex = parseInt(e.currentTarget.dataset.stepIndex);
    let assignmentId = e.currentTarget.dataset.assignmentId;
    let overrides = [...this.data.templateStepOverrides];
    let entry = overrides.find(function(o) { return o.stepIndex === stepIndex; });
    if (entry) {
      let idx = (entry.assignmentIds || []).indexOf(assignmentId);
      if (idx >= 0) {
        entry.assignmentIds.splice(idx, 1);
        entry.personHrNames.splice(idx, 1);
        entry.assignmentViews.splice(idx, 1);
        entry.personHrIds = [...new Set(entry.assignmentViews.map(function(item) { return item.id; }))];
      }
    }
    this.setData({
      templateStepOverrides: overrides,
      templatePreviewSteps: numberPreviewSteps(this.data.templatePreviewSteps, overrides[0])
    });
  },

  onCreateModeChange(e) {
    if (this.data.loading) return;
    this.setData({ createMode: e.currentTarget.dataset.mode });
    this._resumeTemplateReads(true);
  },

  onTitleInput(e) {
    if (this.data.loading) return;
    this.setData({ createTitle: e.detail.value });
  },

  onDescInput(e) {
    if (this.data.loading) return;
    this.setData({ createDesc: e.detail.value });
  },

  // ── Ad-hoc Step Editor ──

  openAdHocStepEditor() {
    if (this.data.loading) return;
    this.setData({
      adHocStepEditorVisible: true,
      adHocStepForm: { name: '', approverType: 'identity', approverIdentityId: '', approverIdentityName: '', approverHrId: '', approverHrName: '', actionType: 'pass', scopeType: 'all', scopeDepartmentId: '', scopeDepartmentName: '', scopeWorkGroupId: '', scopeWorkGroupName: '' },
      identityPickerScopeIndex: 0,
      identityPickerDeptIndex: 0,
      identityPickerWgIndex: 0,
      identityPickerWgOptions: emptyGroupOptions(),
      identityPickerIdentIndex: 0
    });
  },

  closeAdHocStepEditor() {
    this.setData({ adHocStepEditorVisible: false, personPickerVisible: false });
  },

  onAdHocStepField(e) {
    const field = e.currentTarget.dataset.field;
    this.setData({ ['adHocStepForm.' + field]: e.detail.value });
  },

  onAdHocStepTypeChange(e) {
    const type = ['identity', 'specific_person'][e.detail.value] || 'identity';
    this.setData({
      'adHocStepForm.approverType': type,
      'adHocStepForm.approverIdentityId': '',
      'adHocStepForm.approverIdentityName': '',
      'adHocStepForm.approverHrId': '',
      'adHocStepForm.approverHrName': ''
    });
  },

  onAdHocActionTypeChange(e) {
    const val = ['pass', 'sign', 'estamp', 'both', 'either'][e.detail.value] || 'pass';
    this.setData({ 'adHocStepForm.actionType': val });
  },

  // ── Identity mode picker ──

  onIdentityScopeChange(e) {
    const idx = parseInt(e.detail.value);
    this.setData({ identityPickerScopeIndex: idx });
  },

  onIdentityDeptChange(e) {
    const idx = parseInt(e.detail.value);
    changeIdentityDepartment(this, 'identityPicker', idx);
  },

  onIdentityWgChange(e) {
    const idx = parseInt(e.detail.value);
    this.setData({ identityPickerWgIndex: idx });
  },

  onIdentityIdentChange(e) {
    const idx = parseInt(e.detail.value);
    this.setData({ identityPickerIdentIndex: idx });
  },

  // ── Person picker popup (multi-select) ──

  async openPersonPicker() {
    if (this.data.loading || !this.ensureActiveAssignment()) return;
    // 先打开弹窗，再异步加载当前组织内可指定的完整人员目录。
    this.setData({
      personPickerVisible: true,
      personPickerLoading: true,
      personPickerEligibleList: [],
      personPickerMode: '',
      templateOverrideStepIndex: -1,
      personPickerDept: localeCopy.copy_31d4595959,
      personPickerIdent: localeCopy.copy_31d4595959,
      personPickerWg: localeCopy.copy_31d4595959,
      personPickerKeyword: '',
      personPickerSelectedIds: [],
      personPickerSelectedList: [],
      personPickerStepActionType: 'pass'
    });

    const eligibleList = await this._loadEligibleApprovers({ all: true });
    if (!eligibleList) return;
    this._updatePersonPickerOptions(eligibleList);
    this.setData({
      personPickerEligibleList: eligibleList,
      personPickerLoading: false
    });
    this.applyPersonPickerFilters();
  },

  closePersonPicker() {
    this.setData({ personPickerVisible: false, personPickerLoading: false, personPickerMode: '', templateOverrideStepIndex: -1 });
  },

  confirmSharedPersonPicker(e) { this.applyApproverSelection(e, false); },

  applyApproverSelection(e, editing) {
    const prefix = editing ? 'editPersonPicker' : 'personPicker';
    if (this._pageActive === false || !this.data[prefix + 'Visible'] || this.data[prefix + 'Loading']) return;
    const request = this._approverRequest;
    const keys = e.detail && e.detail.keys;
    const current = () => this._pageActive !== false && this.data[prefix + 'Visible']
      && request && orgSession.isRequestCurrent(this, request);
    if (!current() || !Array.isArray(keys)) return showActionIssue('changed');
    if (!editing && this.data.personPickerMode === 'designateNext'
      && (!this.data.nextStepInfo || this.data.nextStepInfo.allowApproverDesignation !== true)) {
      this.closePersonPicker();
      return showShortToast(localeCopy.copy_97d569974c);
    }
    // 从本次可选岗位重新解析人员，不能把同一人的多个岗位合并成一条。
    const source = editing ? this.data.allHrPersons : this.data.personPickerEligibleList;
    const selected = this._selectedAssignmentViews(source, keys);
    for (const item of selected) {
      item.roleTags = pickerModel.roleTags({
        assignmentNatureLabel: item.assignmentNatureLabel,
        departmentName: item.department, identityCategoryName: item.identityCategory,
        workGroupName: item.workGroup, assignmentLabel: item.assignmentLabel
      }, item.name, '', localeCopy.assignmentLabelUnavailable);
    }
    if (selected.length !== keys.length) return showActionIssue('changed');
    this.setData({
      [prefix + 'SelectedIds']: keys,
      [prefix + 'SelectedList']: selected
    }, () => {
      if (!current()) return;
      if (editing) this.confirmEditPersonPicker();
      else this.confirmPersonPicker();
    });
  },

  onPersonPickerDeptChange(e) {
    const opts = this.data.personPickerDeptOpts;
    this.setData({ personPickerDept: opts[parseInt(e.detail.value)] || localeCopy.copy_31d4595959 });
    this.applyPersonPickerFilters();
  },

  onPersonPickerIdentChange(e) {
    const opts = this.data.personPickerIdentOpts;
    this.setData({ personPickerIdent: opts[parseInt(e.detail.value)] || localeCopy.copy_31d4595959 });
    this.applyPersonPickerFilters();
  },

  onPersonPickerWgChange(e) {
    const opts = this.data.personPickerWgOpts;
    this.setData({ personPickerWg: opts[parseInt(e.detail.value)] || localeCopy.copy_31d4595959 });
    this.applyPersonPickerFilters();
  },

  onPersonPickerSearch(e) {
    this.setData({ personPickerKeyword: e.detail.value });
    this.applyPersonPickerFilters();
  },

  applyPersonPickerFilters() {
    let list = [...this.data.personPickerEligibleList];
    const dept = this.data.personPickerDept;
    const ident = this.data.personPickerIdent;
    const wg = this.data.personPickerWg;
    const kw = (this.data.personPickerKeyword || '').trim().toLowerCase();

    list = list.map(function(person) {
      return workContextView.filterCandidateAssignments(person, {
        department: dept === localeCopy.copy_31d4595959 ? '' : dept,
        identityCategory: ident === localeCopy.copy_31d4595959 ? '' : ident,
        workGroup: wg === localeCopy.copy_31d4595959 ? '' : wg,
        keyword: kw
      });
    }).filter(Boolean);

    const selectedIds = this.data.personPickerSelectedIds;
    const candidates = this._decorateAssignmentSelection(list, selectedIds);
    const selectedList = this._selectedAssignmentViews(this.data.personPickerEligibleList, selectedIds);

    this.setData({
      personPickerCandidates: candidates,
      personPickerSelectedList: selectedList
    });
  },

  onPersonToggle(e) {
    const assignmentId = String(e.currentTarget.dataset.assignmentId || '');
    if (!assignmentId) return;
    let sel = [...this.data.personPickerSelectedIds];
    const idx = sel.indexOf(assignmentId);
    if (idx >= 0) sel.splice(idx, 1); else sel.push(assignmentId);
    this.setData({ personPickerSelectedIds: sel });
    this.applyPersonPickerFilters();
  },

  onPersonPickerActionTypeChange(e) {
    this.setData({ personPickerStepActionType: ['pass', 'sign', 'estamp', 'both', 'either'][e.detail.value] || 'pass' });
  },

  confirmPersonPicker() {
    if (this.data.loading) return;
    // If we're in template step override mode, delegate
    if (this.data.templateOverrideStepIndex >= 0) {
      this.confirmTemplateStepPersonPicker();
      return;
    }

    // If we're in next-step designation mode, save to designatedNextPersons
    if (this.data.personPickerMode === 'designateNext') {
      if (this.approvalInputsLocked()) return;
      let designatedList = this.data.personPickerSelectedList;
      if (this._signingDraft && !this._signingDraft.locked) this._signingDraft.designatedNext = designatedList.slice();
      this.setData({
        designatedNextPersons: designatedList.slice(),
        personPickerVisible: false,
        personPickerMode: ''
      });
      return;
    }

    const selected = this.data.personPickerSelectedList;
    if (!selected.length) {
      showShortToast(localeCopy.copy_b66608a15f);
      return;
    }

    const steps = [...this.data.adHocSteps];
    const actionType = this.data.personPickerStepActionType;
    for (const p of selected) {
      steps.push({
        name: p.name + localeCopy.copy_c9695bb971,
        approverType: 'specific_person',
        approverHrId: p.id,
        approverHrName: p.name,
        approverAssignmentId: p.assignmentId,
        approverAssignmentLabel: p.assignmentLabel,
        roleTags: p.roleTags || [],
        approverIdentityId: '',
        approverIdentityName: '',
        actionType,
        conditions: [{
          conditionType: 'person',
          personHrIds: p.id,
          assignmentIds: p.assignmentId
        }]
      });
    }

    this.setData({
      adHocSteps: decorateAdHocSteps(steps),
      adHocStepCountText: localeCopy.stepCount(steps.length),
      personPickerVisible: false
    });
  },

  // ── Confirm single identity step ──

  confirmAdHocStep() {
    if (this.data.loading) return;
    const sf = this.data.adHocStepForm;
    const identities = this.data.allIdentities;

    // Resolve identity from picker
    const identIdx = this.data.identityPickerIdentIndex;
    const identOpts = this.data.identityPickerIdentOptions;

    if (identIdx <= 0) {
      showShortToast(localeCopy.copy_d1856227b6);
      return;
    }

    const identName = identOpts[identIdx];
    const identity = identities.find(i => i.name === identName);
    if (!identity) {
      showShortToast(localeCopy.copy_10d3269bb4);
      return;
    }

    const scope = identityScope(this.data, 'identityPicker');
    if (!scope) return;

    const steps = [...this.data.adHocSteps];
    steps.push({
      name: (sf.name || '').trim(),
      approverType: 'identity',
      approverIdentityId: identity.id,
      approverIdentityName: identity.name,
      approverHrId: '',
      approverHrName: '',
      actionType: sf.actionType,
      ...scope
    });

    this.setData({
      adHocSteps: decorateAdHocSteps(steps),
      adHocStepCountText: localeCopy.stepCount(steps.length),
      adHocStepForm: { name: '', approverType: 'identity', approverIdentityId: '', approverIdentityName: '', approverHrId: '', approverHrName: '', actionType: 'pass', scopeType: 'all', scopeDepartmentId: '', scopeDepartmentName: '', scopeWorkGroupId: '', scopeWorkGroupName: '' },
      adHocStepEditorVisible: false,
      identityPickerScopeIndex: 0,
      identityPickerDeptIndex: 0,
      identityPickerWgIndex: 0,
      identityPickerWgOptions: emptyGroupOptions(),
      identityPickerIdentIndex: 0
    });
  },

  removeAdHocStep(e) {
    if (this.data.loading) return;
    const idx = e.currentTarget.dataset.index;
    const steps = [...this.data.adHocSteps];
    steps.splice(idx, 1);
    this.setData({ adHocSteps: decorateAdHocSteps(steps), adHocStepCountText: localeCopy.stepCount(steps.length) });
  },

  // ── Helpers for step display ──

  getApproverLabel(step) {
    if (step.approverType === 'specific_person' && step.approverHrName) {
      return step.approverHrName;
    }
    if (step.approverIdentityName) {
      return step.approverIdentityName;
    }
    if (step.approverIdentityId) {
      const ident = this.data.allIdentities.find(i => i.id === step.approverIdentityId);
      return ident ? ident.name : step.approverIdentityId;
    }
    if (step.approverHrId) {
      const hr = this.data.allHrPersons.find(p => p.id === step.approverHrId);
      return hr ? hr.name : step.approverHrId;
    }
    return localeCopy.copy_86bbf0d28e;
  },

  getActionLabel(actionType) {
    const kind = normalizeApprovalActionTypeForView(actionType);
    return Object.prototype.hasOwnProperty.call(previewActions, kind) ? previewActions[kind] : kind;
  },

  inferAuditFileMime(fileName, base64) {
    let head = String(base64 || '').slice(0, 16);
    if (head.indexOf('iVBOR') === 0) return 'image/png';
    if (head.indexOf('/9j') === 0) return 'image/jpeg';
    if (head.indexOf('UklGR') === 0) return 'image/webp';
    if (head.indexOf('JVBER') === 0) return 'application/pdf';

    let lowerName = String(fileName || '').toLowerCase();
    if (lowerName.endsWith('.png')) return 'image/png';
    if (lowerName.endsWith('.jpg') || lowerName.endsWith('.jpeg')) return 'image/jpeg';
    if (lowerName.endsWith('.webp')) return 'image/webp';
    if (lowerName.endsWith('.pdf')) return 'application/pdf';
    return '';
  },

  validateAuditUploadFile(fileName, fileSize, base64) {
    let mimeType = this.inferAuditFileMime(fileName, base64);
    if (!mimeType || AUDIT_ALLOWED_MIMES.indexOf(mimeType) < 0) {
      return { ok: false, message: localeCopy.copy_75bca7ebb3 };
    }
    if ((fileSize || 0) > AUDIT_MAX_FILE_SIZE) {
      return { ok: false, message: localeCopy.copy_9288d54fa0 };
    }
    if (String(base64 || '').length > Math.ceil(AUDIT_MAX_FILE_SIZE * 4 / 3) + 1024) {
      return { ok: false, message: localeCopy.copy_9288d54fa0 };
    }
    return { ok: true, mimeType: mimeType };
  },

  // File upload
  chooseFile() {
    if (this.data.loading || this.data.uploading) return;
    const request = orgSession.beginRequest(this, 'uploadedFiles');
    const that = this;
    inputFile({
      count: 3,
      type: 'file',
      success(res) {
        that.uploadFiles(res.tempFiles, request);
      }
    });
  },

  chooseImage() {
    if (this.data.loading || this.data.uploading) return;
    const request = orgSession.beginRequest(this, 'uploadedFiles');
    const that = this;
    inputFile({ type: 'image',
      count: 3,
      sizeType: ['original', 'compressed'],
      sourceType: ['album', 'camera'],
      success(res) {
        const tempFiles = res.tempFilePaths.map((p, i) => ({
          path: p,
          name: `image_${Date.now()}_${i}.jpg`,
          size: res.tempFiles ? (res.tempFiles[i] ? res.tempFiles[i].size : 0) : 0
        }));
        that.uploadFiles(tempFiles, request);
      }
    });
  },

  uploadFiles(tempFiles, request) {
    return this.addAuditAttachments(tempFiles, 'uploadedFiles', 'uploading', request);
  },

  async addAuditAttachments(tempFiles, listKey, busyKey, request) {
    if (!tempFiles || !tempFiles.length || this.data[busyKey] || this.data.loading) return;
    // 原生选文件可能临时隐藏页面。仅在组织、岗位、编辑批次变化或卸载时作废。
    const selection = request || orgSession.beginRequest(this, listKey);
    if (!orgSession.isRequestCurrent(this, selection)) return;
    this.setData({ [busyKey]: true });
    const added = [];
    const failures = [];
    for (const tf of tempFiles) {
      try {
        const base64 = await new Promise(function(resolve, reject) {
          wx.getFileSystemManager().readFile({
            filePath: tf.path, encoding: 'base64',
            success: function(r) { resolve(r.data); },
            fail: reject
          });
        });
        if (!orgSession.isRequestCurrent(this, selection)) return;
        const validation = this.validateAuditUploadFile(tf.name, tf.size || 0, base64);
        if (!validation.ok) {
          failures.push(localeCopy.attachmentReason(tf.name, validation.message));
          continue;
        }
        const fileId = 'file_' + Date.now() + '_' + Math.random().toString(36).slice(2, 8);
        // 文件内容仅供上传，视图只需附件信息。
        if (!this._attachmentContents) this._attachmentContents = {};
        this._attachmentContents[fileId] = base64;
        added.push({
          fileId,
          fileName: tf.name || 'unknown',
          mimeType: validation.mimeType,
          fileSize: tf.size || 0, fileHash: '', tmpPath: tf.path
        });
      } catch (error) {
        if (!orgSession.isRequestCurrent(this, selection)) return;
        failures.push(localeCopy.attachmentReason(tf.name, localeCopy.copy_e4882ec81b));
      }
    }
    const patch = { [busyKey]: false };
    if (added.length) patch[listKey] = this.data[listKey].concat(added);
    this.setData(patch);
    if (failures.length) {
      appToast.showModal({
        title: localeCopy.attachmentFailureTitle,
        content: localeCopy.attachmentFailure(added.length, failures.length, failures.join('\n\n')),
        showCancel: false
      });
    }
  },

  removeUploadedFile(e) {
    if (this.data.loading) return;
    const idx = e.currentTarget.dataset.index;
    const uploaded = [...this.data.uploadedFiles];
    const removed = uploaded.splice(idx, 1)[0];
    if (removed && this._attachmentContents) delete this._attachmentContents[removed.fileId];
    this.setData({ uploadedFiles: uploaded });
  },

  openCreatedDetail() {
    const submissionId = this._createdSubmissionId;
    if (!submissionId || this._pageActive === false) return;
    // 已提交的表单不再解锁。跳转失败时在本页读回详情。
    const stay = () => {
      if (this._pageActive === false || this.data.action === 'view') return;
      this._attachmentContents = null;
      this.setData({ submissionId, action: 'view', pendingActionRead: true, uploadedFiles: [] });
      this.loadDetail();
    };
    try {
      wx.redirectTo({ url: '/subpackages/audit/pages/submissionDetail/submissionDetail?id=' + encodeURIComponent(submissionId), fail: stay });
    } catch (_) { stay(); }
  },

  validateSubmissionFlow(mode, templateId, steps) {
    const d = this.data;
    let message = '';
    if (mode === 'ad_hoc') {
      if (!steps.length) message = localeCopy.copy_9167c33257;
    } else if (d.flowTemplatesState === 'loading' || d.templatePreviewLoading) {
      return false;
    } else if (d.flowTemplatesState === 'failed') {
      message = localeCopy.copy_fbc220bedd;
    } else if (d.flowTemplatesState === 'ready' && !d.flowTemplates.length) {
      message = localeCopy.copy_ca5c78dc29;
    } else if (!templateId) {
      message = localeCopy.copy_0172f60994;
    } else if (!d.templatePreviewSteps.length) {
      message = localeCopy.copy_3a89b81529;
    }
    if (message) showShortToast(message);
    return !message;
  },

  showCreateFeedback(feedback) {
    if (this._pageActive === false) {
      this._pendingCreateFeedback = feedback;
      return;
    }
    if (feedback.contextFailure) return this.showWorkContextGuide(localeCopy.workContextMismatchDescription);
    appToast.showModal({ title: feedback.title, content: feedback.content, showCancel: false });
  },

  checkMySubmissions() {
    if (!this.data.createResultUnknown || this._pageActive === false) return;
    // 打开未筛选的本人申请列表，不沿用进入表单前的状态筛选。
    navigateToTrustedRoute('/subpackages/audit/pages/mySubmissions/mySubmissions');
  },

  async submitAudit() {
    if (this.data.loading || this.data.uploading || this.data.createResultUnknown || this._createdSubmissionId || this._pageActive === false) return;
    if (this.data.personPickerVisible || this.data.adHocStepEditorVisible) return;
    if (!this.ensureActiveAssignment()) return;
    const { createMode, selectedTemplateId, createTitle, createDesc, uploadedFiles, adHocSteps, templateStepOverrides } = this.data;

    if (!createTitle) { showShortToast(localeCopy.copy_b99e01d38c); return; }
    if (!this.validateSubmissionFlow(createMode, selectedTemplateId, adHocSteps)) return;
    if (!uploadedFiles.length) { showShortToast(localeCopy.copy_88218650ba); return; }

    // 点击提交时确定整份申请。文件内容只在逻辑层持有，上传期间不再从表单取值。
    const uploads = uploadedFiles.map(file => ({
      fileName: file.fileName,
      mimeType: file.mimeType,
      fileBase64: (this._attachmentContents && this._attachmentContents[file.fileId]) || file.base64
    }));
    const payload = { title: createTitle, description: createDesc, files: [] };
    if (createMode === 'template') {
      payload.templateId = selectedTemplateId;
      payload.stepOverrides = this.templateOverridesForWrite(templateStepOverrides);
    } else {
      payload.steps = adHocSteps.map(s => ({
        name: s.name || '',
        approverType: s.approverType,
        approverIdentityId: s.approverIdentityId || '',
        approverHrId: s.approverHrId || '',
        approverAssignmentId: s.approverAssignmentId || '',
        actionType: s.actionType || 'pass',
        scopeType: s.scopeType || 'all',
        scopeDepartmentId: s.scopeDepartmentId || '',
        scopeWorkGroupId: s.scopeWorkGroupId || '',
        conditions: Array.isArray(s.conditions) ? s.conditions.map(condition => ({ ...condition })) : []
      }));
    }
    this.setData({ loading: true });
    orgSession.beginRequest(this, 'uploadedFiles');
    const request = orgSession.beginRequest(this, 'createSubmission');
    const current = () => orgSession.isRequestCurrent(this, request);
    try {
      for (const data of uploads) {
        const uploadRes = await callFunction({ name: 'uploadAuditFile', data });
        if (!current()) return;
        if (!auditUploadReady(uploadRes)) throw new Error('audit_upload_incomplete');
        payload.files.push({
          fileId: uploadRes.fileId,
          fileName: uploadRes.fileName,
          mimeType: uploadRes.mimeType,
          fileSize: uploadRes.fileSize,
          fileHash: uploadRes.fileHash,
          fileToken: uploadRes.fileToken
        });
      }
    } catch (e) {
      if (!current()) return;
      this.setData({ loading: false });
      if (!e || !e.silent) this.showCreateFeedback({ title: localeCopy.copy_c363ddef77, content: localeCopy.copy_060a64d6e7 });
      return;
    }

    let result;
    try {
      result = createMode === 'template'
        ? await callFunction({ name: 'startAuditSubmission', data: payload })
        : await callFunction({ name: 'startAdHocAudit', data: payload });
    } catch (error) {
      result = error;
    }
    if (!current()) return;
    const outcome = classifyAuditCreateResult(result);
    if (outcome === 'created') {
      this._createdSubmissionId = result.id;
      return this.openCreatedDetail();
    }
    this.setData({ loading: false, createResultUnknown: outcome === 'unknown' });
    if (result && result.silent) return;
    if (outcome === 'unknown') {
      return this.showCreateFeedback({ title: feedbackCopy.unknownTitle, content: localeCopy.createResultUnknown });
    }
    this.showCreateFeedback({
      title: localeCopy.copy_c363ddef77,
      contextFailure: workContextView.isContextFailure(result),
      content: createMode === 'template' && result.status === 'not_found'
        ? feedbackCopy.referenceChanged : getErrorText(result, feedbackCopy.writeRejected)
    });
  },

  // ═══════════════════════════════════════════════
  // View Detail
  // ═══════════════════════════════════════════════

  async loadDetail() {
    const decision = this._rejectedDecision;
    if (decision && !decision.current()) return;
    const request = orgSession.beginRequest(this, 'submissionDetail');
    const submissionId = this.data.submissionId;
    this._pendingDetailOpened = null;
    const opened = () => {
      const { submission, userIsSubmitter } = this.data;
      if (!orgSession.isRequestCurrent(this, request) || this.data.loading || this.data.signingReadFailed
        || this.data.detailReadError || !submission || submission.id !== submissionId || this.data.submissionId !== submissionId) return;
      if (this._pageActive === false) {
        this._pendingDetailOpened = opened;
        return;
      }
      // 每次实际展示详情后独立记录本人所见的进度。不等已读返回，也不以通知是否确认过为条件。
      const { status, currentStepIndex } = submission;
      if (userIsSubmitter === true && status && Number.isInteger(currentStepIndex) && currentStepIndex >= 0) {
        const { updatedAt } = submission;
        callFunction({ name: 'markSubmissionRead', data: { submissionId, readState: { status, currentStepIndex } } }).then(result => {
          // 快速返回时详情已经卸载，但同一会话的申请列表仍需要这次回执。
          if (!orgSession.isCurrent(request.snapshot)) return;
          if (result && result.status === 'success') {
            require('../../../../utils/eventBus').emit('audit:submissionRead', { id: submissionId, status, currentStepIndex, updatedAt });
          } else if (result && result.status === 'state_changed') {
            // 已有新进度，保留未读并让下一次消息查询取最新结果。
            require('../../../../utils/messageQueries').invalidate();
          }
        }, () => {
          // 网络中断时服务端可能已写入。按成功写入的规则清除本次会话的消息缓存，不重发。
          if (orgSession.isRequestCurrent(this, request)) require('../../../../utils/messageQueries').invalidate();
        });
      }
      if (this._submissionOpened) return;
      const channel = this.getOpenerEventChannel && this.getOpenerEventChannel();
      if (channel && typeof channel.emit === 'function') {
        this._submissionOpened = true;
        channel.emit('auditSubmissionOpened', submissionId);
      }
    };
    const check = this._editCheck;
    const data = { submissionId };
    if (check && !check.rejected && check.editRequestId) {
      data.editVersion = check.editVersion;
      data.editRequestId = check.editRequestId;
    }
    this.setData({ loading: true, signingReadFailed: true, detailReadError: '' });
    try {
      const res = await callFunction({ name: 'getSubmissionDetail', data });
      if (!orgSession.isRequestCurrent(this, request) || (decision && !decision.current())) return;
      if (submissionId && res && res.status === 'success' && res.submission && res.submission.id === submissionId) {
        const decisionState = decision && reviewRejectedDecision(res, decision);
        if (decisionState === 'incomplete') throw new Error(feedbackCopy.readFailed);
        if (decisionState === 'editable') {
          // 保留原来的弹窗及取消前草稿，避免复核把驳回理由、签章和下一级指定人清空。
          this._rejectedDecision = null;
          this.setData({ loading: false, signingReadFailed: false });
          if (this._pageActive !== false) showShortToast(decision.message || feedbackCopy.writeRejected);
          return;
        }
        const submitter = presentAuditSubmitter(res.submission, res.events, localeCopy.legacySubmitterNamePlaceholder);
        const assignment = workContextView.normalizeSnapshot(submitter.snapshot);
        const submissionView = Object.assign({}, res.submission, {
          submitter,
          submittedAssignmentTags: submitterRoleTags(submitter, assignment, res.submission, res.events),
          submittedAssignmentText: assignment.isAdministrativeContext ? '' : assignment.assignmentLabel
            ? localeCopy.submittedWithAssignment(assignment.assignmentLabel) : localeCopy.submissionRoleMissing
        });
        const submissionStatus = submissionView.status;
        // 重提成功必定开启新一轮。旧的撤回或驳回记录不能重新开放提交按钮。
        if (this._resubmittedRound && this.isEditableStatus(submissionStatus)
          && !(res.steps || []).some(step => Number(step.round) > this._resubmittedRound)) throw res;
        const currentStepIndex = submissionView.currentStepIndex || 0;

        // Build flow timeline from server events + steps
        let serverEvents = res.events || [];
        const allSteps = (res.steps || []).map(normalizeApprovalStepForView);
        // 第 0 轮保存的是待重提配置，不属于第一轮历史，也不参与当前审批进度。
        const rawSteps = allSteps.filter(step => !isRevisionDraft(step));
        let flowTimeline = [];

        // 1. Build lifecycle nodes from ALL server events — no filtering
        //    Every event (submit/withdraw/resubmit/approve/reject/edit) is part of the audit trail
        let lifecycleEvents = serverEvents;

        // Build a lookup map: key = round_stepIndex_eventType → operatorName
        // Used to resolve the ACTUAL operator (not the designated approver) for step nodes
        let eventOperatorMap = {};
        for (let eomi = 0; eomi < lifecycleEvents.length; eomi++) {
          let eo = lifecycleEvents[eomi];
          if ((eo.eventType === 'approve' || eo.eventType === 'reject') && eo.stepIndex != null) {
            let eoKey = (eo.round || 1) + '_' + eo.stepIndex + '_' + eo.eventType;
            eventOperatorMap[eoKey] = {
              operatorPersonId: eo.operatorPersonId || '',
              comment: flowText(eo.comment),
              time: formatAuditTime(eo.createdAt, eo.createdAtReviewStatus),
              assignmentView: workContextView.normalizeSnapshot(eo.operatorContextSnapshot)
            };
          }
        }

        // 2. Group steps by round
        let rounds = {};
        for (let si = 0; si < rawSteps.length; si++) {
          let s = rawSteps[si];
          let r = s.round || 1;
          if (!rounds[r]) rounds[r] = [];
          rounds[r].push(s);
        }
        let roundKeys = Object.keys(rounds).sort(function(a, b) { return Number(a) - Number(b); });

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

        // Only show submit if there IS a submit event (not for drafts with no events)
        if (initialSubmit) {
          flowTimeline.push({
            _key: 'lifecycle_submit', round: initialSubmit.round || 1,
            type: 'lifecycle',
            event: 'submit',
            label: localeCopy.copy_c94eb77b73,
            time: formatAuditTime(initialSubmit.createdAt, initialSubmit.createdAtReviewStatus),
            iconName: 'file',
            operatorName: initialSubmit.operatorName || '',
            operatorPersonId: initialSubmit.operatorPersonId || '',
            operatorAssignmentView: workContextView.normalizeSnapshot(initialSubmit.operatorContextSnapshot),
            comment: ''
          });
        }

        // 4. For each round, show steps with lifecycle events between
        let nextEventIdx = usedEventIdx;

        for (let ri = 0; ri < roundKeys.length; ri++) {
          let round = Number(roundKeys[ri]);
          let roundSteps = rounds[round].sort(function(a, b) { return a.sortOrder - b.sortOrder; });

          // If round > 1, show ALL lifecycle events between previous round and this round's resubmit
          if (round > 1) {
            // Find the resubmit event index for this round
            let resubmitEvtIdx = -1;
            for (let ei3 = nextEventIdx; ei3 < lifecycleEvents.length; ei3++) {
              if (lifecycleEvents[ei3].eventType === 'resubmit' && lifecycleEvents[ei3].round === round) {
                resubmitEvtIdx = ei3;
                break;
              }
            }

            // Show ALL events BEFORE the resubmit (e.g., withdraw, edit)
            // that happened between the previous round and this resubmit
            let untilIdx = resubmitEvtIdx >= 0 ? resubmitEvtIdx : lifecycleEvents.length;
            for (let eiPre = nextEventIdx; eiPre < untilIdx; eiPre++) {
              let interEvt = lifecycleEvents[eiPre];
              if (interEvt.eventType === 'approve' || interEvt.eventType === 'reject') {
                continue;
              }
              let interIconMap = { withdraw: 'chevron-right', resubmit: 'edit', submit: 'file', edit: 'edit', approve: 'check', reject: 'x' };
              let interLabelMap = { withdraw: localeCopy.copy_0f438fa581, resubmit: localeCopy.copy_aed5de2d69, submit: localeCopy.copy_c94eb77b73, edit: localeCopy.copy_cacc39a0fd, approve: localeCopy.copy_126a0e1f4c, reject: localeCopy.copy_e4c3cdbf04 };
              let interStepLabel = '';
              if ((interEvt.eventType === 'approve' || interEvt.eventType === 'reject') && interEvt.stepIndex) {
                interStepLabel = localeCopy.stepNumber(interEvt.stepIndex);
              }
              flowTimeline.push({
                _key: 'lifecycle_inter_' + interEvt.id, round: interEvt.round || 1,
                type: 'lifecycle',
                event: interEvt.eventType,
                label: interLabelMap[interEvt.eventType] || interEvt.eventType,
                subLabel: [interEvt.round > 1 ? localeCopy.roundNumber(interEvt.round) : '', interStepLabel].filter(Boolean).join(' · '),
                time: formatAuditTime(interEvt.createdAt, interEvt.createdAtReviewStatus),
                iconName: interIconMap[interEvt.eventType] || 'clock',
                comment: interEvt.comment || '',
                operatorName: interEvt.operatorName || '',
                operatorPersonId: interEvt.operatorPersonId || '',
                operatorAssignmentView: workContextView.normalizeSnapshot(interEvt.operatorContextSnapshot)
              });
            }

            if (resubmitEvtIdx >= 0) {
              let resubmitEvt = lifecycleEvents[resubmitEvtIdx];
              flowTimeline.push({
                _key: 'lifecycle_resubmit_r' + round, round,
                type: 'lifecycle',
                event: 'resubmit',
                label: localeCopy.copy_aed5de2d69,
                subLabel: localeCopy.roundNumber(round),
                time: formatAuditTime(resubmitEvt.createdAt, resubmitEvt.createdAtReviewStatus),
                iconName: 'edit',
                operatorName: resubmitEvt.operatorName || '',
                operatorPersonId: resubmitEvt.operatorPersonId || '',
                operatorAssignmentView: workContextView.normalizeSnapshot(resubmitEvt.operatorContextSnapshot),
                comment: ''
              });
              nextEventIdx = resubmitEvtIdx + 1;
            } else {
              // Fallback: still show round marker even if no event
              flowTimeline.push({
                _key: 'lifecycle_resubmit_r' + round, round,
                type: 'lifecycle',
                event: 'resubmit',
                label: localeCopy.copy_aed5de2d69,
                subLabel: localeCopy.roundNumber(round),
                iconName: 'edit',
                operatorName: '',
                comment: ''
              });
              nextEventIdx = lifecycleEvents.length;
            }
          }

          let hasProcessedSteps = false;
          let hasFutureSteps = false;

          // Determine the max round for hiding stale pending steps
          let maxRoundForSteps = Math.max.apply(null, roundKeys.map(function(k) { return Number(k); }));

          for (let si2 = 0; si2 < roundSteps.length; si2++) {
            let step = roundSteps[si2];
            let flowNodeClass, flowDotClass, flowIcon, flowStatusLabel, flowTagClass;

            // For non-last rounds, skip pending steps that were never reached
            // (they belong to a completed/abandoned round and would show as confusing "○ 未到达")
            if (round < maxRoundForSteps && step.status === 'pending') {
              // Only skip if the step was beyond what was processed in that round
              // Keep rejected/approved steps from old rounds
              continue;
            }

            const conditionView = buildConditions(step, conditionCopy);
            const approverDesc = conditionView.summary;

            const actionLabel = this.getActionLabel(step.actionType);
            let completedStepLabelMap = { pass: localeCopy.copy_8984f2dd04, sign: localeCopy.copy_3ef3c50164, estamp: localeCopy.copy_0657662c42, either: signingCopy.signedOrStamped, both: localeCopy.copy_db18a7c8cf };
            let completedStepLabel = completedStepLabelMap[step.actionType] || localeCopy.copy_8e66e528a2;

            if (step.status === 'rejected') {
              flowNodeClass = 'flow-node-rejected';
              flowDotClass = 'flow-dot-rejected';
              flowIcon = 'cross';
              flowStatusLabel = localeCopy.copy_70d7f7f742;
              flowTagClass = 'flow-tag-rejected';
            } else if (submissionStatus === 'approved') {
              flowNodeClass = 'flow-node-done';
              flowDotClass = 'flow-dot-done';
              flowIcon = 'check';
              flowStatusLabel = completedStepLabel;
              flowTagClass = 'flow-tag-done';
            } else if (submissionStatus === 'pending' || submissionStatus === 'draft') {
              flowNodeClass = 'flow-node-pending';
              flowDotClass = 'flow-dot-pending';
              flowIcon = 'number';
              flowStatusLabel = localeCopy.copy_03c3f77e01;
              flowTagClass = 'flow-tag-pending';
            } else if (step.status === 'approved') {
              flowNodeClass = 'flow-node-done';
              flowDotClass = 'flow-dot-done';
              flowIcon = 'check';
              flowStatusLabel = completedStepLabel;
              flowTagClass = 'flow-tag-done';
            } else if (step.sortOrder === currentStepIndex && step.status === 'pending' && submissionStatus === 'in_progress') {
              flowNodeClass = 'flow-node-active';
              flowDotClass = 'flow-dot-active';
              flowIcon = 'number';
              flowStatusLabel = localeCopy.copy_532a477356;
              flowTagClass = 'flow-tag-active';
            } else if (step.sortOrder < currentStepIndex) {
              flowNodeClass = 'flow-node-done';
              flowDotClass = 'flow-dot-done';
              flowIcon = 'check';
              flowStatusLabel = completedStepLabel;
              flowTagClass = 'flow-tag-done';
            } else {
              flowNodeClass = 'flow-node-pending';
              flowDotClass = 'flow-dot-pending';
              flowIcon = 'number';
              flowStatusLabel = localeCopy.copy_9baefe7c49;
              flowTagClass = 'flow-tag-pending';
              hasFutureSteps = true;
            }

            if (step.status === 'approved' || step.status === 'rejected' ||
                (step.sortOrder === currentStepIndex && step.status === 'pending' && submissionStatus === 'in_progress')) {
              hasProcessedSteps = true;
            }

            // Look up the ACTUAL operator from the audit event (not the designated approver)
            let eventKey = (step.round || 1) + '_' + step.sortOrder + '_' + (step.status === 'approved' ? 'approve' : 'reject');
            let eventInfo = eventOperatorMap[eventKey] || {};
            const presented = presentAuditStep(submissionView, step, res.events || [],
              maxRoundForSteps);
            const actualOperatorName = presented.actorName;
            if (presented.state === 'active') {
              flowNodeClass = 'flow-node-active'; flowDotClass = 'flow-dot-active'; flowIcon = 'clock';
              flowStatusLabel = signingCopy.processing; flowTagClass = 'flow-tag-active';
            } else if (presented.state === 'stopped') {
              flowNodeClass = 'flow-node-pending'; flowDotClass = 'flow-dot-pending'; flowIcon = 'clock';
              flowStatusLabel = signingCopy.stopped; flowTagClass = 'flow-tag-pending';
            } else if (presented.state === 'future') {
              flowNodeClass = 'flow-node-pending'; flowDotClass = 'flow-dot-pending'; flowIcon = 'number';
              flowStatusLabel = signingCopy.future; flowTagClass = 'flow-tag-pending';
            }
            if (presented.bypassed) {
              flowNodeClass = 'flow-node-pending'; flowDotClass = 'flow-dot-pending'; flowIcon = 'number';
              flowStatusLabel = directApprovalCopy.audit.bypassedUntilDirectDecision; flowTagClass = 'flow-tag-pending';
            }
            let actualComment = eventInfo.comment || step.comment || '';
            let actualProcessedAt = eventInfo.time || (step.processedAt
              ? formatAuditTime(step.processedAt, step.processedAtReviewStatus)
              : '');

            flowTimeline.push({
              _key: 'step_' + step.id,
              type: 'step',
              id: step.id,
              sortOrder: step.sortOrder || (si2 + 1),
              stepName: step.stepName || step.name || '',
              approverType: step.approverType,
              approverHrId: step.approverHrId,
              approverName: step.approverName,
              operatorName: actualOperatorName,
              directApproval: presented.directApproval,
              originalApproversText: (step.originalApproverNames || []).map(flowText).filter(Boolean).join(' · '),
              operatorPersonId: eventInfo.operatorPersonId || '',
              approverIdentityId: step.approverIdentityId,
              approverIdentityName: step.approverIdentityName,
              scopeType: step.scopeType,
              scopeDepartmentId: step.scopeDepartmentId,
              scopeDepartmentName: step.scopeDepartmentName,
              scopeWorkGroupId: step.scopeWorkGroupId,
              scopeWorkGroupName: step.scopeWorkGroupName,
              actionType: step.actionType,
              allowApproverDesignation: step.allowApproverDesignation === true,
              status: step.status,
              comment: actualComment,
              rejectionReason: step.status === 'rejected' ? (eventInfo.comment || step.rejectionReason || '') : step.rejectionReason,
              round: step.round,
              processedAtText: actualProcessedAt,
              processedAssignmentView: actualOperatorName && eventInfo.assignmentView
                && (eventInfo.assignmentView.assignmentLabel || eventInfo.assignmentView.isAdministrativeContext)
                ? eventInfo.assignmentView
                : workContextView.normalizeSnapshot(step.processedContextSnapshot),
              flowNodeClass: flowNodeClass,
              flowDotClass: flowDotClass,
              flowIcon: flowIcon,
              flowStatusLabel: flowStatusLabel,
              flowTagClass: flowTagClass,
              approverDesc: approverDesc,
              actionLabel: actionLabel,
              conditionView
            });
          }

          // Inject separator — only for the LAST round
          let maxRound = Math.max.apply(null, roundKeys.map(function(k) { return Number(k); }));
          if (hasProcessedSteps && hasFutureSteps && round === maxRound) {
            let remainingCount = roundSteps.filter(function(rs) {
              return rs.status === 'pending' && rs.sortOrder > currentStepIndex;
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
                  _key: 'separator_r' + round + '_remaining', round,
                  type: 'separator',
                  label: localeCopy.remainingApprovalSteps(remainingCount)
                });
              }
            }
          }
        }

        // 5. Remaining lifecycle events after last round — show ALL event types
        let lateIconMap = { withdraw: 'chevron-right', resubmit: 'edit', submit: 'file', edit: 'edit', approve: 'check', reject: 'x' };
        let lateLabelMap = { withdraw: localeCopy.copy_0f438fa581, resubmit: localeCopy.copy_aed5de2d69, submit: localeCopy.copy_c94eb77b73, edit: localeCopy.copy_cacc39a0fd, approve: localeCopy.copy_126a0e1f4c, reject: localeCopy.copy_e4c3cdbf04 };
        for (let ei4 = nextEventIdx; ei4 < lifecycleEvents.length; ei4++) {
          let lateEvt = lifecycleEvents[ei4];
          if (lateEvt.eventType === 'approve' || lateEvt.eventType === 'reject') {
            continue;
          }
          flowTimeline.push({
            _key: 'lifecycle_late_' + lateEvt.id, round: lateEvt.round || 1,
            type: 'lifecycle',
            event: lateEvt.eventType,
            label: lateLabelMap[lateEvt.eventType] || lateEvt.eventType,
            subLabel: lateEvt.round > 1 ? localeCopy.roundNumber(lateEvt.round) : '',
            time: formatAuditTime(lateEvt.createdAt, lateEvt.createdAtReviewStatus),
            iconName: lateIconMap[lateEvt.eventType] || 'clock',
            operatorName: lateEvt.operatorName || '',
            operatorPersonId: lateEvt.operatorPersonId || '',
            operatorAssignmentView: workContextView.normalizeSnapshot(lateEvt.operatorContextSnapshot),
            comment: lateEvt.comment || ''
          });
        }

        if (submissionStatus === 'approved') {
          let lastApproveEvt = null;
          for (let lai = lifecycleEvents.length - 1; lai >= 0; lai--) {
            if (lifecycleEvents[lai].eventType === 'approve') {
              lastApproveEvt = lifecycleEvents[lai];
              break;
            }
          }
          flowTimeline.push({
            _key: 'lifecycle_final_approved', round: lastApproveEvt ? lastApproveEvt.round || 1 : Math.max(1, ...rawSteps.map(step => step.round || 1)),
            type: 'lifecycle',
            event: 'approved',
            label: lastApproveEvt && lastApproveEvt.operatorContextSnapshot && lastApproveEvt.operatorContextSnapshot.directApproval ? directApprovalCopy.directApprovalEvent : localeCopy.copy_126a0e1f4c,
            subLabel: localeCopy.copy_1188f4f2ad,
            time: lastApproveEvt
              ? formatAuditTime(lastApproveEvt.createdAt, lastApproveEvt.createdAtReviewStatus)
              : '',
            iconName: 'check',
            operatorName: lastApproveEvt ? (lastApproveEvt.operatorName || '') : '',
            operatorPersonId: lastApproveEvt ? (lastApproveEvt.operatorPersonId || '') : '',
            operatorAssignmentView: workContextView.normalizeSnapshot(lastApproveEvt && lastApproveEvt.operatorContextSnapshot),
            comment: lastApproveEvt ? (lastApproveEvt.comment || '') : ''
          });
        }

        // ── Compute flow progress ──
        // 进度和修改申请都以最近一次实际提交的流程为准。
        const progressState = calculateWorkflowProgress(rawSteps);
        let stepsPerRound = progressState.stepsPerRound;
        let currentRoundApproved = progressState.approvedCount;
        let flowProgressPercent, flowProgressText;

        if (!rawSteps.length) {
          flowProgressPercent = 0;
          flowProgressText = '';
        } else if (submissionStatus === 'approved') {
          flowProgressPercent = 100;
          flowProgressText = localeCopy.allComplete(stepsPerRound);
        } else if (submissionStatus === 'rejected') {
          const rejectedStep = progressState.rejectedStep;
          flowProgressPercent = Math.round((currentRoundApproved / stepsPerRound) * 100);
          flowProgressText = rejectedStep ? localeCopy.rejectedAt(rejectedStep.sortOrder, stepsPerRound) : localeCopy.copy_5d5af942c5;
        } else if (submissionStatus === 'pending') {
          flowProgressPercent = 0;
          flowProgressText = localeCopy.awaitingSubmission(stepsPerRound);
        } else if (submissionStatus === 'withdrawn') {
          flowProgressPercent = Math.round((currentRoundApproved / stepsPerRound) * 100);
          flowProgressText = localeCopy.withdrawnProgress(stepsPerRound);
        } else {
          // in_progress
          flowProgressPercent = Math.round((currentRoundApproved / stepsPerRound) * 100);
          flowProgressText = localeCopy.pendingStep(currentStepIndex, stepsPerRound);
        }

        // Detect active step for inline approval UI
        let activeApprovalStep = null;
        let nextStepInfo = null;
        for (let fi = 0; fi < flowTimeline.length; fi++) {
          if (flowTimeline[fi].type === 'step') {
            if (flowTimeline[fi].flowNodeClass === 'flow-node-active') {
              activeApprovalStep = flowTimeline[fi];
            }
            // The first future step right after the active one is the "next step"
            if (!nextStepInfo && activeApprovalStep && flowTimeline[fi].sortOrder === (activeApprovalStep.sortOrder + 1)) {
              nextStepInfo = {
                sortOrder: flowTimeline[fi].sortOrder,
                stepText: localeCopy.stepNumber(flowTimeline[fi].sortOrder),
                conditionView: flowTimeline[fi].conditionView,
                approverDesc: flowTimeline[fi].approverDesc,
                allowApproverDesignation: flowTimeline[fi].allowApproverDesignation === true
              };
            }
          }
        }

        // Fallback: if active step not found via flowTimeline, find it from rawSteps
        // (handles edge cases where the flowTimeline filtering skips the active step)
        let computedActiveStepId = activeApprovalStep ? activeApprovalStep.id : '';
        if (!activeApprovalStep && rawSteps.length > 0 && submissionStatus === 'in_progress') {
          // Find max round first
          let maxRound2 = 0;
          for (let si3 = 0; si3 < rawSteps.length; si3++) {
            maxRound2 = Math.max(maxRound2, rawSteps[si3].round || 1);
          }
          // Find pending step matching currentStepIndex from latest round
          for (let si4 = 0; si4 < rawSteps.length; si4++) {
            let rawStep = rawSteps[si4];
            if ((rawStep.round || 1) === maxRound2 &&
                rawStep.sortOrder === currentStepIndex &&
                rawStep.status === 'pending') {
              activeApprovalStep = {
                id: rawStep.id,
                sortOrder: rawStep.sortOrder,
                stepName: rawStep.stepName || rawStep.name || '',
                stepText: rawStep.stepName || rawStep.name || localeCopy.stepNumber(rawStep.sortOrder),
                actionType: rawStep.actionType,
                actionLabel: this.getActionLabel(rawStep.actionType),
                approverDesc: buildConditions(rawStep, conditionCopy).summary,
                round: rawStep.round || 1,
                conditionView: buildConditions(rawStep, conditionCopy),
                processedAssignmentView: workContextView.normalizeSnapshot(rawStep.processedContextSnapshot)
              };
              computedActiveStepId = rawStep.id;
              break;
            }
          }
        }

        if (activeApprovalStep && !nextStepInfo) {
          let latestRound = rawSteps.reduce(function(max, item) {
            return Math.max(max, item.round || 1);
          }, 1);
          let nextRawStep = rawSteps.find(function(item) {
            return (item.round || 1) === latestRound && item.sortOrder === activeApprovalStep.sortOrder + 1;
          });
          if (nextRawStep) {
            nextStepInfo = {
              sortOrder: nextRawStep.sortOrder,
              stepText: localeCopy.stepNumber(nextRawStep.sortOrder),
              conditionView: buildConditions(nextRawStep, conditionCopy),
              approverDesc: buildConditions(nextRawStep, conditionCopy).summary,
              allowApproverDesignation: nextRawStep.allowApproverDesignation === true
            };
          }
        }

        if (!orgSession.isRequestCurrent(this, request)) return;
        const directSteps = res.canDirectApprove ? (res.directApprovalSteps || []).map(item => {
          const step = flowTimeline.find(node => node.id === item.stepId);
          return step && { ...step, actionType: item.actionType, stepText: item.name || localeCopy.stepNumber(item.index) };
        }).filter(Boolean) : [];
        const directMaterialSteps = directSteps.filter(step => step.actionType !== 'pass');
        const selectedDirect = directMaterialSteps.find(step => step.id === this.data.directStepId);
        this._ordinaryApprovalStep = activeApprovalStep;
        if (selectedDirect) { activeApprovalStep = selectedDirect; computedActiveStepId = selectedDirect.id; }
        if ((res.canApproveCurrentStep || selectedDirect) && activeApprovalStep) {
          this._signingDraft = this.openStepDraft(activeApprovalStep, res.files || [], !!selectedDirect);
          this._signingStepId = activeApprovalStep.id;
          this._signingDraft.pendingRead = false;
        } else if (decision) {
          this._signingDraft = null;
          this._signingStepId = '';
        } else if (this._signingDraft) { this._signingDraft.locked = true; this._signingDraft.pendingRead = false; }
        flowTimeline.forEach(prepareFlowNode);
        const flowRounds = groupAuditRounds(submissionView, rawSteps, serverEvents).map(group => {
          const nodes = flowTimeline.filter(node => Number(node.round || 1) === group.round);
          const signatures = (res.signatures || []).filter(item => Number(item.round || 1) === group.round)
            .map(item => Object.assign({}, item, { roundText: localeCopy.roundNumber(item.round || 1), signedAtText: formatAuditDetailTime(item.signedAt, item.signedAtReviewStatus) }));
          const hasDetails = Boolean(nodes.length || signatures.length);
          return {
            round: group.round, title: signingCopy.roundTitle.replace('{0}', group.round),
            status: group.status, statusText: signingCopy.roundStates[group.status] || signingCopy.stopped,
            signatures, nodes, hasDetails, expanded: hasDetails && group.expanded
          };
        });
        const pendingReason = this._unverifiedDecision;
        const restoreReason = pendingReason && pendingReason.reason && !selectedDirect && res.canApproveCurrentStep
          && pendingReason.submissionId === submissionView.id && pendingReason.stepId === computedActiveStepId
          && orgSession.isRequestCurrent(this, pendingReason.request);
        this._rejectionEditor = null;
        const ownsSubmission = res.userIsSubmitter && this.data.hasActiveAssignment;
        const canEdit = Boolean(ownsSubmission && res.canUpdateSubmission !== false && this.isEditableStatus(submissionStatus));
        const review = this.reviewSubmissionEdit(res, allSteps, canEdit, check);
        // 冲突对照和正常重提共用一份只读预览。只有第 0 轮已保存的步骤可标为重提方案。
        const hasSavedRevision = canEdit && submissionStatus !== 'draft' && allSteps.length > rawSteps.length;
        const latestRevision = review.patch.latestRevision || (hasSavedRevision
          ? readOnlyRevision(allSteps.filter(isRevisionDraft)) : null);
        this._submissionVersion = res.editVersion || '';
        this._editCheck = null;
        this._resubmittedRound = 0;
        this._submitterReadError = '';
        this.setData({
          ...review.patch,
          hasSavedRevision, latestRevision,
          loading: false, signingReadFailed: false, pendingActionRead: false,
          submission: submissionView,
          rejectedStepText: Number.isInteger(Number(submissionView.previousRejectStepIndex)) && Number(submissionView.previousRejectStepIndex) > 0 ? localeCopy.rejectedAtStep(submissionView.previousRejectStepIndex) : localeCopy.rejectedStepUnknown,
          flowTimeline: flowTimeline,
          flowRounds,
          rawStepCount: rawSteps.length,
          steps: allSteps,
          files: res.files || [],
          signatures: (res.signatures || []).map((item) => Object.assign({}, item, {
            roundText: localeCopy.roundNumber(item.round || 1),
            signedAtText: formatAuditDetailTime(item.signedAt, item.signedAtReviewStatus)
          })),
          flowProgressPercent: flowProgressPercent,
          flowProgressText: flowProgressText,
          activeApprovalStepId: computedActiveStepId,
          activeApprovalStep: activeApprovalStep,
          directSteps, directMaterialSteps, directStepId: selectedDirect ? selectedDirect.id : '',
          designatedNextPersons: this._signingDraft && !this._signingDraft.locked ? this._signingDraft.designatedNext || [] : [],
          nextStepInfo: nextStepInfo,
          approvalVisible: false,
          approvalStepId: '',
          approvalAction: '',
          approvalComment: this._signingDraft && !this._signingDraft.locked ? this._signingDraft.comment || '' : '',
          rejectionReason: restoreReason ? pendingReason.reason : '',
          pendingSignatures: computedActiveStepId === (this._signingStepId || '') ? this.signingMaterialViews() : [],
          approvalWarning: '',
          // User role flags for conditional UI
          userIsSubmitter: res.userIsSubmitter || false,
          userIsApprover: Boolean(res.userIsApprover && this.data.hasActiveAssignment),
          canApproveCurrentStep: Boolean(res.canApproveCurrentStep && this.data.hasActiveAssignment),
          canUpdateSubmission: canEdit,
          canWithdrawSubmission: Boolean(ownsSubmission && res.canWithdrawSubmission !== false
            && (submissionStatus === 'in_progress' || submissionStatus === 'rejected')),
          userIsAdmin: res.userIsAdmin || false,
          expandedNodeKey: ''
        }, opened);
        this._unverifiedDecision = null;
        this._rejectedDecision = null;
        if (decisionState === 'handled') {
          this._approvalReplay = true;
          this._approvalReplayTitle = reviewedStepTitle(decision.step, this.data.canApproveCurrentStep && activeApprovalStep, localeCopy);
          require('../../../../utils/eventBus').emit('approval:done');
        }
        if (this._approvalReplay) this.showApprovalReplay();
        else if (decisionState === 'denied' && this._pageActive !== false) showShortToast(feedbackCopy.forbidden);
        else if (decisionState === 'replaced' && this._pageActive !== false) showShortToast(feedbackCopy.writeRejected);
        else if (review.notice && this._pageActive !== false) showShortToast(review.notice);

        if ((res.canApproveCurrentStep || selectedDirect) && activeApprovalStep) {
          const draft = this._signingDraft, files = res.files || [];
          wx.nextTick(() => { if (this._pageActive && draft === this._signingDraft && !draft.locked) signingAssets.warm(draft, files, []); });
          if (!selectedDirect && ['stamp', 'estamp', 'both', 'either'].includes(activeApprovalStep.actionType)) this.loadAvailableStamps();
        }
      } else {
        throw res;
      }
    } catch (e) {
      if (!orgSession.isRequestCurrent(this, request)) return;
      if (decision) {
        if (!decision.current()) return;
        const detailReadError = e && ['forbidden', 'not_found'].includes(e.status) ? feedbackCopy.resourceUnavailable
          : e && e.timedOut ? feedbackCopy.readTimeout : feedbackCopy.readFailed;
        this._rejectionEditor = null;
        this.setData({ loading: false, detailReadError, approvalVisible: false, approvalStepId: '', approvalAction: '' });
        if (this._pageActive !== false) showShortToast(detailReadError);
        return;
      }
      const detailReadError = this._submitterReadError || (this._approvalReplay ? localeCopy.approvalAlreadyHandled
        : this.data.pendingActionRead ? signingCopy.pendingRead
        : this._unverifiedDecision ? localeCopy.copy_0531ed9e78
        : e && e.status === 'not_found' ? feedbackCopy.resourceUnavailable
          : getErrorText(e, feedbackCopy.readFailed) || feedbackCopy.readFailed);
      this.setData({ loading: false, detailReadError });
      if (this._pageActive !== false) showShortToast(detailReadError);
    }
  },

  // ═══════════════════════════════════════════════
  // Approval Actions
  // ═══════════════════════════════════════════════

  openApprove(e) {
    const stepId = e.currentTarget.dataset.stepId;
    const current = () => this._pageActive && !this.data.approvalVisible && !this.approvalInputsLocked()
      && this.data.canApproveCurrentStep && !this.data.directStepId && stepId === this.data.activeApprovalStepId;
    if (!stepId || !current()) return;
    const query = this.createSelectorQuery();
    query.select('#active-approval-card').boundingClientRect();
    query.selectViewport().scrollOffset();
    query.exec(([card, viewport]) => {
      if (!card || !viewport || !current()) return;
      const scrollTop = Math.max(0, viewport.scrollTop + card.top - this.data.navTopPx - 8);
      wx.pageScrollTo({ scrollTop, duration: 300 });
    });
  },

  openReject(e) {
    if (this._pageActive === false || this.data.approvalVisible || this.data.loading || this.data.directApproving
      || this.data.pendingActionRead || this.data.signingReadFailed || this.data.directStepId) return;
    const stepId = e.currentTarget.dataset.stepId;
    if (!stepId || stepId !== this.data.activeApprovalStepId || !this.data.canApproveCurrentStep) {
      showShortToast(localeCopy.copy_29f31e5552);
      return;
    }
    this._rejectionEditor = {
      request: orgSession.beginRequest(this, 'rejectionEditor'), submissionId: this.data.submissionId,
      stepId, reason: this.data.rejectionReason
    };
    this.setData({
      approvalVisible: true,
      approvalStepId: stepId,
      approvalAction: 'reject'
    });
  },

  isRejectionEditorCurrent() {
    const editor = this._rejectionEditor;
    return editor && editor.submissionId === this.data.submissionId && editor.stepId === this.data.activeApprovalStepId
      && editor.stepId === this.data.approvalStepId && orgSession.isRequestCurrent(this, editor.request);
  },

  closeApproval() {
    if (this.data.loading || !this.data.approvalVisible) return;
    const original = this.isRejectionEditorCurrent() ? this._rejectionEditor.reason : '';
    this._rejectionEditor = null;
    this.setData({ approvalVisible: false, approvalAction: '', approvalStepId: '', rejectionReason: original });
  },

  approvalInputsLocked() {
    const { loading, pendingActionRead, signingReadFailed, directApproving } = this.data;
    return loading || pendingActionRead || signingReadFailed || directApproving;
  },

  onApprovalCommentInput(e) {
    if (this.approvalInputsLocked()) return;
    if (this._signingDraft && !this._signingDraft.locked) this._signingDraft.comment = e.detail.value;
    this.setData({ approvalComment: e.detail.value });
  },

  onRejectionReasonInput(e) {
    if (this.approvalInputsLocked()) return;
    if (this.data.approvalVisible && !this.isRejectionEditorCurrent()) return;
    this.setData({ rejectionReason: e.detail.value });
  },

  // ═══════════════════════════════════════════════
  // Signature Source Picker (saved signatures + new drawing)
  // ═══════════════════════════════════════════════

  // Open signature source picker for a specific file
  addSignatureForFile(e) {
    if (this.approvalInputsLocked()) return;
    const { fileId, fileName } = e.currentTarget.dataset;
    this.setData({
      sigSourceFileId: fileId,
      sigSourceFileName: fileName,
      sigSourcePickerVisible: true,
      sigSourceLoading: true,
      sigSourceError: '',
      mySignatures: []
    });
    return this.loadMySignatures();
  },

  closeSigSourcePicker() {
    this._signatureSourceRequest = null;
    this.setData({ sigSourcePickerVisible: false, sigSourceLoading: false, sigSourceError: '', mySignatures: [] });
  },

  async loadMySignatures() {
    if (!this.data.sigSourcePickerVisible || this._pageActive === false) return;
    const request = orgSession.beginRequest(this, 'signatureSources');
    this._signatureSourceRequest = request;
    if (!this.data.sigSourceLoading) this.setData({ sigSourceLoading: true, sigSourceError: '', mySignatures: [] });
    let result;
    try {
      result = await callFunction({ name: 'listMySignatures', data: {} });
    } catch (error) {
      result = error;
    }
    if (this._signatureSourceRequest !== request || !this.data.sigSourcePickerVisible
      || this._pageActive === false || !orgSession.isRequestCurrent(this, request)) return;
    const rows = readSignatureTemplates(result);
    const message = rows ? '' : getErrorText(result, signingCopy.signatureFailed) || signingCopy.signatureFailed;
    this.setData({ sigSourceLoading: false, sigSourceError: message, mySignatures: rows || [] });
    if (message) showShortToast(message);
  },

  onSelectSavedSignature(e) {
    if (this.approvalInputsLocked() || !this.data.sigSourcePickerVisible || this._pageActive === false) return;
    const request = this._signatureSourceRequest;
    const row = this.data.mySignatures.find(item => item.id === e.currentTarget.dataset.sigId);
    if (!request || !orgSession.isRequestCurrent(this, request) || !row
      || typeof row.imageData !== 'string' || !row.imageData.trim()) return showShortToast(signingCopy.signatureFailed);
    const that = this;
    const sigImage = row.imageData;
    let fileId = this.data.sigSourceFileId;
    let sigs = this.signingMaterials();
    let newSig = {
      _idx: 'sig_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6),
      fileId: fileId,
      signatureType: 'signature',
      stampName: '',
      stampId: '',
      imageData: sigImage,
      positionX: 0.5,
      positionY: 0.3,
      size: 1,
      rotation: 0,
      page: 1
    };
    newSig.posText = this._computeSigPosText(newSig);
    sigs.push(newSig);
    this.setSigningMaterials(sigs, {
      mySignatures: [],
      sigSourcePickerVisible: false,
      approvalWarning: ''
    });
    this.updateApprovalWarning();

    // Auto-open placement popup for positioning (autoOpened: cancel removes the sig)
    wx.nextTick(() => {
      that._openPlacementForIdx(newSig._idx, true);
    });
  },

  // User wants to draw a new signature — open signature pad from picker
  onOpenNewSignaturePad() {
    let fileId = this.data.sigSourceFileId;
    this._showSignaturePad(fileId, true);
  },

  _showSignaturePad(fileId, closeSourcePicker) {
    this.setData({
      currentSignatureFileId: fileId,
      signaturePadVisible: false,
      sigSourcePickerVisible: closeSourcePicker ? false : this.data.sigSourcePickerVisible
    });
    const draft = this.ensureSigningDraft();
    if (!draft || draft.locked || draft.pendingRead) return;
    const scope = orgSession.getSnapshot(), stepId = this.data.activeApprovalStep.id;
    const file = { id: 'blank-signature-' + Date.now(), fileName: signingCopy.padTitle };
    signingDrafts.setHandoff({ draft: { files: {}, materials: [], locked: false }, file, pad: true,
      sourceFile: this.data.files.find(item => item.id === fileId),
      allowSaveTemplate: true, mode: 'pen', submissionId: this.data.submissionId,
      stepId, round: this.data.activeApprovalStep.round || 1, directApproval: !!this.data.directStepId,
      confirm: exports => {
        if (!orgSession.isCurrent(scope) || !this.data.activeApprovalStep || this.data.activeApprovalStep.id !== stepId || !exports.length) return;
        this.onSignatureConfirm({ detail: { imageData: exports[0].imageData } });
      } });
    navigateToTrustedRoute('/subpackages/audit/pages/signing/signing');
  },

  openStepDraft(step, files, directApproval) {
    const snapshot = orgSession.getSnapshot();
    signingDrafts.store.bind(JSON.stringify([snapshot.orgId, snapshot.contextId, snapshot.role]));
    const key = [this.data.submissionId, step.id, step.round || 1,
      ...files.map(file => file.id + ':' + file.fileHash)].join('|');
    return signingDrafts.store.open(directApproval ? key + '|direct' : key);
  },
  ensureSigningDraft() {
    const step = this.data.activeApprovalStep;
    if (!step || this.data.directApproving || (!this.data.canApproveCurrentStep && this.data.directStepId !== step.id)) return null;
    this._signingDraft = this.openStepDraft(step, this.data.files, !!this.data.directStepId);
    this._signingStepId = step.id;
    return this._signingDraft;
  },
  signingMaterials() { return materialsOfAuditDraft(this._signingDraft); },
  signingMaterialViews() {
    return this.signingMaterials().reverse().map(item => {
      const view = Object.assign({}, item, { isInk: String(item._idx).startsWith('ink_'), posText: this._computeSigPosText(item) });
      delete view.imageData; delete view.previewSrc;
      return view;
    });
  },
  setSigningMaterials(items, extra) {
    const draft = this.ensureSigningDraft();
    if (!draft) return;
    this._materialRollback = inkHistory.clone(draft);
    items.filter(item => !String(item._idx).startsWith('ink_')).forEach(item => {
      if (!draft.materials.some(row => row._idx === item._idx)) inkHistory.addMaterial(signingDrafts.store.file(draft, item.fileId).history, draft.materials, item);
    });
    draft.materials.forEach(item => { if (item.layerOrder == null) item.layerOrder = require('../../../../utils/auditInk').nextLayerOrder(); });
    this.setData(Object.assign({}, extra || {}, { pendingSignatures: this.signingMaterialViews() }));
  },
  restoreSigningMaterials() { this.setData({ pendingSignatures: this.signingMaterialViews() }); this.updateApprovalWarning(); },
  prepareSigningPreview(fileId) {
    const file = (this.data.files || []).find(item => item.id === fileId);
    if (!file) return null;
    const page = this._signingDraft && this._signingDraft.files[fileId] ? this._signingDraft.files[fileId].currentPage || 1 : 1;
    const preview = { fileId, fileHash: file.fileHash, page, scope: orgSession.getSnapshot() };
    const draft = this.ensureSigningDraft();
    if (!draft) return null;
    preview.promise = signingAssets.preview(draft, file, page).then(value => ({ response: value.response }), () => ({ response: null }));
    return preview;
  },
  openSigningWorkspace(fileId, mode, active, autoOpened) {
    if (this.approvalInputsLocked()) return;
    const draft = this.ensureSigningDraft(), file = (this.data.files || []).find(item => item.id === fileId);
    if (!draft || !file || draft.locked || draft.pendingRead) return;
    const rollback = autoOpened && this._materialRollback || inkHistory.clone(draft);
    this._materialRollback = null;
    const prepared = this._preparedSigningPreview;
    const previewRequest = prepared && prepared.fileId === fileId && prepared.fileHash === file.fileHash && orgSession.isCurrent(prepared.scope)
      ? prepared : this.prepareSigningPreview(fileId);
    this._preparedSigningPreview = null;
    signingDrafts.setHandoff({ draft, file, mode: mode || 'browse', active: active || '', rollback, directApproval: !!this.data.directStepId,
      previewRequest,
      submissionId: this.data.submissionId, stepId: this.data.activeApprovalStep.id, round: this.data.activeApprovalStep.round || 1,
      confirm: () => { if (this._pageActive && this._signingStepId === this.data.activeApprovalStepId) this.restoreSigningMaterials(); } });
    navigateToTrustedRoute('/subpackages/audit/pages/signing/signing');
  },
  directSignForFile(event) {
    if (!this.data.directStepId && !this.ensureActiveAssignment()) return;
    this.openSigningWorkspace(event.currentTarget.dataset.fileId, 'pen');
  },

  // 是否保存到个人签名库已由签署页确认并等待结果，返回详情后只放置本次签名。
  onSignatureConfirm(e) {
    let that = this;
    let imageData = e.detail.imageData;
    let fileId = this.data.currentSignatureFileId;

    let newIdx = '_sig_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6);
    let sigs = this.signingMaterials();
    let newSig = {
      _idx: newIdx,
      fileId: fileId,
      signatureType: 'signature',
      stampName: '',
      stampId: '',
      imageData: imageData,
      positionX: 0.5,
      positionY: 0.3,
      size: 1,
      rotation: 0,
      page: 1
    };
    newSig.posText = this._computeSigPosText(newSig);
    sigs.push(newSig);
    this.setSigningMaterials(sigs, {
      signaturePadVisible: false,
      sigSourcePickerVisible: false,
      approvalWarning: ''
    });
    this.updateApprovalWarning();

    // Auto-open placement popup for this new signature (autoOpened: cancel removes it)
    wx.nextTick(() => {
      that._openPlacementForIdx(newSig._idx, true);
    });
  },

  // Compute display text for signature/stamp position (used in approval dialog list)
  _computeSigPosText: function (sig) {
    if (!sig || sig.positionX == null || sig.positionY == null) return '';
    let text = (sig.positionX * 100).toFixed(1) + '%, ' + (sig.positionY * 100).toFixed(1) + '%';
    if (sig.page && sig.page > 1) text += ' · ' + localeCopy.pageNumber(sig.page);
    return text;
  },

  // 草稿按图层顺序保存，页面倒序展示并按文件分组。定位和移除都只认该材料的标识。
  _openPlacementForIdx(materialId, autoOpened) {
    if (this.approvalInputsLocked()) return;
    const selected = this.data.pendingSignatures.find(item => item._idx === materialId);
    if (!selected) return showActionIssue('changed');
    this.openSigningWorkspace(selected.fileId, String(selected._idx).startsWith('ink_') ? 'pen' : 'move', selected._idx, autoOpened);
  },

  _dataUrlToTempFile(dataUrl, prefix) {
    return new Promise(function(resolve, reject) {
      if (!dataUrl || typeof dataUrl !== 'string' || dataUrl.indexOf('data:') !== 0) {
        resolve(dataUrl || '');
        return;
      }
      let match = dataUrl.match(/^data:([^;]+);base64,(.*)$/);
      if (!match) {
        resolve(dataUrl);
        return;
      }
      let mime = match[1];
      let ext = mime.indexOf('jpeg') >= 0 || mime.indexOf('jpg') >= 0 ? 'jpg'
        : mime.indexOf('png') >= 0 ? 'png'
          : mime.indexOf('webp') >= 0 ? 'webp' : 'bin';
      let filePath = wx.env.USER_DATA_PATH + '/' + prefix + '_' + Date.now() + '_' + Math.random().toString(36).slice(2, 8) + '.' + ext;
      wx.getFileSystemManager().writeFile({
        filePath: filePath,
        data: match[2],
        encoding: 'base64',
        success: function() { resolve(filePath); },
        fail: reject
      });
    });
  },

  async _preparePlacementItemPreviews(items) {
    let result = [];
    for (let i = 0; i < items.length; i++) {
      let item = Object.assign({}, items[i]);
      if ((!item.previewSrc || item.previewSrc.indexOf('data:') === 0) && item.imageData) {
        try {
          item.previewSrc = await this._dataUrlToTempFile(item.imageData, 'audit_sign_preview');
        } catch (e) {
          item.previewSrc = item.imageData;
        }
      }
      result.push(item);
    }
    return result;
  },

  closeSignaturePad() {
    this.setData({ signaturePadVisible: false });
  },

  async confirmApproval() {
    if (!this.data.approvalVisible || this.data.approvalAction !== 'reject' || this.data.loading) return;
    if (!this.isRejectionEditorCurrent() || !this.data.canApproveCurrentStep) {
      this.closeApproval();
      showShortToast(localeCopy.copy_29f31e5552);
      return;
    }
    return this.submitStepDecision('reject');
  },

  // ── Next-step person designation ──

  async openDesignateNextPersonPicker() {
    if (this.approvalInputsLocked() || !this.ensureActiveAssignment()) return;
    if (!this.data.nextStepInfo || this.data.nextStepInfo.allowApproverDesignation !== true) {
      showShortToast(localeCopy.copy_97d569974c);
      return;
    }
    this.setData({
      personPickerVisible: true,
      personPickerLoading: true,
      personPickerEligibleList: [],
      personPickerMode: 'designateNext',
      personPickerDept: localeCopy.copy_31d4595959,
      personPickerIdent: localeCopy.copy_31d4595959,
      personPickerWg: localeCopy.copy_31d4595959,
      personPickerKeyword: '',
      personPickerSelectedIds: [],
      personPickerSelectedList: [],
      personPickerStepActionType: 'pass'
    });

    // Load eligible approvers from server
    const eligibleList = await this._loadEligibleApprovers({ submissionId: this.data.submissionId });
    if (!eligibleList) return;
    this._updatePersonPickerOptions(eligibleList);

    // Pre-populate with current designation
    let preIds = (this.data.designatedNextPersons || []).map(function(p) { return p.assignmentId; }).filter(Boolean);
    let preList = this._selectedAssignmentViews(eligibleList, preIds);
    this.setData({
      personPickerEligibleList: eligibleList,
      personPickerLoading: false,
      personPickerVisible: true,
      personPickerDept: localeCopy.copy_31d4595959,
      personPickerIdent: localeCopy.copy_31d4595959,
      personPickerWg: localeCopy.copy_31d4595959,
      personPickerKeyword: '',
      personPickerSelectedIds: preIds,
      personPickerSelectedList: preList,
      personPickerStepActionType: 'pass',
      personPickerMode: 'designateNext'  // signals confirmPersonPicker to save to designatedNextPersons
    });
    this.applyPersonPickerFilters();
  },

  removeDesignatedNextPerson(e) {
    if (this.approvalInputsLocked()) return;
    let assignmentId = e.currentTarget.dataset.assignmentId;
    let list = (this.data.designatedNextPersons || []).filter(function(p) { return p.assignmentId !== assignmentId; });
    if (this._signingDraft && !this._signingDraft.locked) this._signingDraft.designatedNext = list;
    this.setData({ designatedNextPersons: list });
  },

  // ═══════════════════════════════════════════════
  // Signature & Stamp Actions
  // ═══════════════════════════════════════════════

  // Open stamp picker for a specific file
  addStampForFile(e) {
    if (this.approvalInputsLocked()) return;
    let fileId = e.currentTarget.dataset.fileId;
    let fileName = e.currentTarget.dataset.fileName;
    this.setData({
      stampPickFileId: fileId,
      stampPickFileName: fileName,
      stampPickerVisible: true
    });
    this.loadAvailableStamps();
  },

  // Load stamps available to the current user
  showStampError(message) {
    this.setData({ stampNotice: message });
    if (this._pageActive && this.data.stampPickerVisible) showShortToast(message);
  },
  async loadAvailableStamps() {
    if (this.data.directStepId) return this.loadDirectApprovalStamps();
    if (this._stampRequest) return this._stampRequest;
    if (this._stampDirectoryAt && Date.now() - this._stampDirectoryAt < 5000 && !this.data.stampNotice) return;
    const request = orgSession.beginRequest(this, 'availableStamps');
    const started = Date.now();
    this.setData({ stampLoading: !(this.data.availableStamps || []).length, stampNotice: '' });
    this._stampRequest = this.fetchAvailableStamps(request, started);
    try { await this._stampRequest; } finally { this._stampRequest = null; }
  },
  async fetchAvailableStamps(request, started) {
    try {
      const draft = this.ensureSigningDraft();
      if (!draft) return;
      const res = (await signingAssets.directory(draft)).response;
      if (!orgSession.isRequestCurrent(this, request) || this.data.directStepId || draft !== this._signingDraft) return;
      if (res.status === 'success') {
        this._stampDirectoryAt = started;
        this.setData({ availableStamps: (res.stamps || []).map(item => ({ ...item, selectionId: item.id })) });
        signingAssets.warm(draft, [], res.stamps || []);
      } else this.showStampError(signingCopy.stampFailed);
    } catch (e) {
      if (orgSession.isRequestCurrent(this, request)) this.showStampError(signingCopy.stampFailed);
    } finally {
      if (orgSession.isRequestCurrent(this, request)) this.setData({ stampLoading: false });
    }
  },

  async loadDirectApprovalStamps() {
    const request = orgSession.beginRequest(this, 'directApprovalStamps');
    const stepId = this.data.directStepId;
    const current = () => orgSession.isRequestCurrent(this, request) && this.data.directStepId === stepId;
    this.setData({ stampLoading: true, stampNotice: '', availableStamps: [] });
    try {
      const res = await callFunction({ name: 'listDirectApprovalStamps', data: {} });
      if (!current()) return;
      if (res.status !== 'success') return this.showStampError(signingCopy.stampFailed);
      const existingStamp = this.data.directMaterialSteps.flatMap(step => materialsOfAuditDraft(this.openStepDraft(step, this.data.files, true)))
        .find(item => item.signatureType === 'stamp' && item.stampAssignmentId);
      this.setData({ availableStamps: directAuditStampChoices(res.sources, existingStamp && existingStamp.stampAssignmentId) });
    } catch (_) {
      if (current()) this.showStampError(signingCopy.stampFailed);
    } finally { if (current()) this.setData({ stampLoading: false }); }
  },

  closeStampPicker() {
    this.setData({ stampPickerVisible: false });
  },

  // User selected a stamp from the picker
  async onStampSelect(e) {
    let that = this;
    let stampId = e.currentTarget.dataset.stampId;
    let stampName = e.currentTarget.dataset.stampName;
    let stampImage = e.currentTarget.dataset.stampImage;
    const stampAssignmentId = e.currentTarget.dataset.stampAssignmentId;
    const directStepId = this.data.directStepId;
    const stampScope = orgSession.getSnapshot(), selectedFileId = this.data.stampPickFileId;
    if (this.data.stampImageBusy || this.approvalInputsLocked()) return;
    this._preparedSigningPreview = this.prepareSigningPreview(selectedFileId);
    this.setData({ stampImageBusy: true, stampNotice: '' });
    try {
      const response = directStepId
        ? await callFunction({ name: 'listDirectApprovalStamps', data: { stampId, stampAssignmentId } })
        : (await signingAssets.stamp(this.ensureSigningDraft(), stampId)).response;
      if (this.approvalInputsLocked() || !orgSession.isCurrent(stampScope) || !this.data.stampPickerVisible || selectedFileId !== this.data.stampPickFileId
        || directStepId !== this.data.directStepId) return;
      if (directStepId && response.stamp) response.imageData = response.stamp.imageData;
      if (response.status !== 'success' || !response.imageData) throw new Error('stamp_unavailable');
      stampImage = response.imageData;
    } catch (_) {
      if (orgSession.isCurrent(stampScope) && this._pageActive && selectedFileId === this.data.stampPickFileId
          && directStepId === this.data.directStepId) this.showStampError(signingCopy.imageFailed);
      return;
    }
    finally { if (orgSession.isCurrent(stampScope) && this._pageActive) this.setData({ stampImageBusy: false }); }
    let fileId = this.data.stampPickFileId;
    let sigs = this.signingMaterials();
    let newStampSig = {
      _idx: 'stamp_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6),
      fileId: fileId,
      signatureType: 'stamp',
      stampName: stampName,
      stampId: stampId,
      stampAssignmentId,
      imageData: stampImage,
      positionX: 0.5,
      positionY: 0.3,
      size: 1,
      rotation: 0,
      page: 1
    };
    newStampSig.posText = this._computeSigPosText(newStampSig);
    sigs.push(newStampSig);
    this.setSigningMaterials(sigs, {
      stampPickerVisible: false,
      approvalWarning: ''
    });
    this.updateApprovalWarning();

    // Auto-open placement popup (autoOpened: cancel removes the stamp)
    wx.nextTick(() => {
      that._openPlacementForIdx(newStampSig._idx, true);
    });
  },

  // Remove a pending signature/stamp
  removePendingSign(e) {
    const draft = this._signingDraft;
    if (this.approvalInputsLocked() || !draft || draft.locked) return;
    const material = this.signingMaterials().find(item => item._idx === e.currentTarget.dataset.materialId);
    if (!material) return showActionIssue('changed');
    const file = signingDrafts.store.file(draft, material.fileId);
    const id = String(material._idx).startsWith('ink_') ? material.inkLayerId || material._idx.slice(('ink_' + material.fileId + '_').length) : material._idx;
    inkHistory.deleteLayer(file.history, draft.materials, material.page || 1, id);
    file.exports = file.exports.filter(item => item._idx !== material._idx);
    this.setData({ pendingSignatures: this.signingMaterialViews(), approvalWarning: '' });
    this.updateApprovalWarning();
  },

  // Open placement popup (called from "调整位置" button on pending signatures)
  openPlacement(e) {
    this._openPlacementForIdx(e.currentTarget.dataset.materialId);
  },

  // Load file preview (image or PDF page) from server
  async loadFilePreview(fileId, page) {
    const request = orgSession.beginRequest(this, 'placementPreview');
    const current = () => this._pageActive !== false && this.data.placementVisible
      && fileId === this.data.placementFileId && orgSession.isRequestCurrent(this, request);
    const showPreviewError = error => {
      if (!current()) return;
      this.setData({ placementLoading: false, placementFileImage: '' });
      showShortToast(getErrorText(error, signingCopy.failed));
    };
    try {
      let res = await callFunction({
        name: 'getAuditFilePreview',
        data: { fileId: fileId, page: page || 1 }
      });
      if (!current()) return;
      if (res.status === 'success' && res.data) {
        const pageFactsKnown = Number.isInteger(res.page) && Number.isInteger(res.totalPages) && res.page > 0 && res.totalPages >= res.page;
        let updateData = {
          placementTotalPages: res.totalPages || 1,
          placementCurrentPage: res.page || 1,
          placementPageText: pageFactsKnown ? localeCopy.pageNumber(res.page) : localeCopy.pagePositionUnknown,
          placementPagePosition: pageFactsKnown ? localeCopy.pagePosition(res.page, res.totalPages) : localeCopy.pagePositionUnknown,
          placementPageFactsKnown: pageFactsKnown,
          placementFileMime: res.mimeType || this.data.placementFileMime,
          placementLoading: false
        };
        const previewDataUrl = 'data:' + (res.previewMime || 'image/png') + ';base64,' + res.data;
        updateData.placementFileImage = await this._dataUrlToTempFile(previewDataUrl, 'audit_file_preview').catch(() => previewDataUrl);
        if (current()) this.setData(updateData);
      } else {
        showPreviewError(res);
      }
    } catch (e) {
      if (!current() || (e && e.silent)) return;
      // Fall back to old method for images
      try {
        let fallbackRes = await callFunction({ name: 'getAuditFile', data: { fileId: fileId } });
        if (!current()) return;
        if (fallbackRes.status === 'success' && fallbackRes.data && fallbackRes.mimeType && fallbackRes.mimeType.indexOf('image/') === 0) {
          let fallbackDataUrl = 'data:' + fallbackRes.mimeType + ';base64,' + fallbackRes.data;
          const fallbackSrc = await this._dataUrlToTempFile(fallbackDataUrl, 'audit_file_preview').catch(() => fallbackDataUrl);
          if (current()) this.setData({
            placementFileImage: fallbackSrc,
            placementLoading: false
          });
        } else {
          showPreviewError(fallbackRes);
        }
      } catch (error) {
        showPreviewError(error);
      }
    }
  },

  // Switch PDF page in placement preview
  onPlacementPageChange(e) {
    let direction = e.currentTarget.dataset.dir; // 'prev' or 'next'
    let newPage = this.data.placementCurrentPage;
    if (direction === 'prev') {
      newPage = Math.max(1, newPage - 1);
    } else {
      newPage = Math.min(this.data.placementTotalPages, newPage + 1);
    }
    if (newPage !== this.data.placementCurrentPage) {
      this.setData({
        placementCurrentPage: newPage,
        placementPageText: this.data.placementPageFactsKnown ? localeCopy.pageNumber(newPage) : localeCopy.pagePositionUnknown,
        placementPagePosition: this.data.placementPageFactsKnown ? localeCopy.pagePosition(newPage, this.data.placementTotalPages) : localeCopy.pagePositionUnknown,
        placementFileImage: '',
        placementLoading: true
      });
      this.loadFilePreview(this.data.placementFileId, newPage);
    }
  },

  closePlacement() {
    // ★ 还原快照：本轮所有修改（位置/大小/旋转/新增副本）全部丢弃
    if (this._placementSnapshot) {
      this.setData({
        pendingSignatures: JSON.parse(JSON.stringify(this._placementSnapshot))
      });
      this._placementSnapshot = null;
      this.updateApprovalWarning();
    }
    this.setData({ placementVisible: false, placementAutoOpened: false });
  },

  onPlacementItemTap(e) {
    let idx = parseInt(e.currentTarget.dataset.sigIdx);
    let sigs = this.data.pendingSignatures || [];
    let sig = sigs[idx];
    if (!sig) return;

    let oldPage = this.data.placementCurrentPage;
    let px = sig.positionX != null ? sig.positionX : 0.5;
    let py = sig.positionY != null ? sig.positionY : 0.3;
    let page = sig.page || oldPage || 1;
    this.setData({
      placementActiveIdx: idx,
      placementType: sig.signatureType || this.data.placementType,
      placementPreviewX: px,
      placementPreviewY: py,
      placementSize: Math.round((sig.size || 1) * 100),
      placementRotation: sig.rotation || 0,
      placementCurrentPage: page,
      placementPageText: this.data.placementPageFactsKnown ? localeCopy.pageNumber(page) : localeCopy.pagePositionUnknown,
      placementPagePosition: this.data.placementPageFactsKnown ? localeCopy.pagePosition(page, this.data.placementTotalPages) : localeCopy.pagePositionUnknown,
      placementPosText: (px * 100).toFixed(1) + '%, ' + (py * 100).toFixed(1) + '%'
    });

    if (this.data.placementFileMime === 'application/pdf' && page !== oldPage) {
      this.setData({ placementFileImage: '', placementLoading: true });
      this.loadFilePreview(this.data.placementFileId, page);
    }
  },

  // Handle tap on placement canvas — update position relative to the preview image.
  // ★ Coordinates are unified to viewport (absolute) before computing the ratio,
  //    so scroll state and element nesting never cause drift.
  onPlacementTap(e) {
    let that = this;
    let point = that._getTapClientPoint(e);
    if (!point) return;

    // Step 1: get scroll-view rect to resolve element-relative coords
    wx.createSelectorQuery().select('#placementCanvas').boundingClientRect(function(canvasRect) {
      if (!canvasRect) return;

      // Step 2: unify to viewport-absolute CSS pixels
      let absX = point.isAbsolute ? point.x : (canvasRect.left + point.x);
      let absY = point.isAbsolute ? point.y : (canvasRect.top + point.y);

      // Step 3: get preview image rect (viewport-absolute)
      wx.createSelectorQuery().select('#placementPreviewImage').boundingClientRect(function(imgRect) {
        // Fallback to scroll-view if image not found (placeholder / loading)
        let ref = (imgRect && imgRect.width > 0) ? imgRect : canvasRect;

        let px = Math.max(0, Math.min(1, (absX - ref.left) / (ref.width || 1)));
        let py = Math.max(0, Math.min(1, (absY - ref.top) / (ref.height || 1)));
        that._applyPlacementPosition(px, py);
      }).exec();
    }).exec();
  },

  addPlacementCopy() {
    let baseIdx = this.data.placementActiveIdx;
    let sigs = [...(this.data.pendingSignatures || [])];
    let base = sigs[baseIdx];
    if (!base) {
      showShortToast(localeCopy.copy_32a2bb57fd);
      return;
    }

    let px = this.data.placementPreviewX >= 0
      ? this.data.placementPreviewX
      : (base.positionX != null ? base.positionX : 0.5);
    let py = this.data.placementPreviewY >= 0
      ? this.data.placementPreviewY
      : (base.positionY != null ? base.positionY : 0.3);
    let page = this.data.placementCurrentPage || base.page || 1;
    let newSig = Object.assign({}, base, {
      _idx: (base.signatureType || 'signature') + '_' + Date.now() + '_' + Math.random().toString(36).slice(2, 8),
      positionX: px,
      positionY: py,
      size: base.size || (this.data.placementSize / 100) || 1,
      rotation: base.rotation != null ? base.rotation : (this.data.placementRotation || 0),
      page: page
    });
    newSig.posText = this._computeSigPosText(newSig);
    sigs.push(newSig);

    let newIdx = sigs.length - 1;
    let items = [...(this.data.placementItems || []), {
      dispIdx: newIdx,
      imageData: newSig.imageData,
      previewSrc: newSig.previewSrc || newSig.imageData || '',
      positionX: px,
      positionY: py,
      size: newSig.size,
      rotation: newSig.rotation,
      page: page,
      signatureType: newSig.signatureType
    }];

    this.setData({
      pendingSignatures: sigs,
      placementItems: items,
      placementActiveIdx: newIdx,
      placementType: newSig.signatureType || this.data.placementType,
      placementPreviewX: px,
      placementPreviewY: py,
      placementPosText: (px * 100).toFixed(1) + '%, ' + (py * 100).toFixed(1) + '%',
      approvalWarning: ''
    });

    this._preparePlacementItemPreviews(items).then((prepared) => {
      if (this.data.placementVisible) {
        this.setData({ placementItems: prepared });
      }
    });
    this.updateApprovalWarning();
  },

  // Extract tap/touch coordinates.
  // Returns {x, y, isAbsolute} where isAbsolute=true means viewport coords (clientX/Y),
  // isAbsolute=false means element-relative coords (e.detail.x/y from bindtap).
  _getTapClientPoint(e) {
    let touch = (e.changedTouches && e.changedTouches[0]) || (e.touches && e.touches[0]);
    if (touch && Number.isFinite(Number(touch.clientX)) && Number.isFinite(Number(touch.clientY))) {
      return {
        x: Number(touch.clientX),
        y: Number(touch.clientY),
        isAbsolute: true   // clientX/Y are viewport-relative CSS pixels
      };
    }
    // bindtap events: e.detail.x/y are relative to the tapped element
    if (e.detail && e.detail.x != null && e.detail.y != null) {
      return { x: e.detail.x, y: e.detail.y, isAbsolute: false };
    }
    return null;
  },

  // Apply placement position to active signature
  _applyPlacementPosition(px, py) {
    let that = this;
    let normalizedX = Math.max(0, Math.min(1, Number(px) || 0));
    let normalizedY = Math.max(0, Math.min(1, Number(py) || 0));
    let idx = that.data.placementActiveIdx;
    let sigs = [...that.data.pendingSignatures];
    let items = [...that.data.placementItems];
    let page = that.data.placementCurrentPage;

    if (idx >= 0 && idx < sigs.length) {
      sigs[idx].positionX = normalizedX;
      sigs[idx].positionY = normalizedY;
      sigs[idx].page = page;
      sigs[idx].posText = this._computeSigPosText(sigs[idx]);
    }

    // Update placementItems for visual preview
    for (let i = 0; i < items.length; i++) {
      if (items[i].dispIdx === idx) {
        items[i].positionX = normalizedX;
        items[i].positionY = normalizedY;
        items[i].page = page;
        break;
      }
    }

    that.setData({
      placementPreviewX: normalizedX,
      placementPreviewY: normalizedY,
      placementPosText: (normalizedX * 100).toFixed(1) + '%, ' + (normalizedY * 100).toFixed(1) + '%',
      pendingSignatures: sigs,
      placementItems: items
    });
  },

  _applyPlacementTransform(size, rotation) {
    let idx = this.data.placementActiveIdx;
    let sigs = [...this.data.pendingSignatures];
    let items = [...this.data.placementItems];
    let safeSize = Math.max(0.5, Math.min(2.2, Number(size) || 1));
    let safeRotation = Math.max(-180, Math.min(180, Number(rotation) || 0));

    if (idx >= 0 && idx < sigs.length) {
      sigs[idx].size = safeSize;
      sigs[idx].rotation = safeRotation;
    }

    for (let i = 0; i < items.length; i++) {
      if (items[i].dispIdx === idx) {
        items[i].size = safeSize;
        items[i].rotation = safeRotation;
        break;
      }
    }

    this.setData({
      placementSize: Math.round(safeSize * 100),
      placementRotation: Math.round(safeRotation),
      pendingSignatures: sigs,
      placementItems: items
    });
  },

  onPlacementSizeChange(e) {
    this._applyPlacementTransform((Number(e.detail.value) || 100) / 100, this.data.placementRotation || 0);
  },

  onPlacementRotationChange(e) {
    this._applyPlacementTransform((this.data.placementSize || 100) / 100, Number(e.detail.value) || 0);
  },

  nudgePlacementRotation(e) {
    let delta = Number(e.currentTarget.dataset.delta) || 0;
    this._applyPlacementTransform((this.data.placementSize || 100) / 100, (this.data.placementRotation || 0) + delta);
  },

  resetPlacementTransform() {
    this._applyPlacementTransform(1, 0);
  },

  // Save the adjusted position and page
  confirmPlacement() {
    let idx = this.data.placementActiveIdx;
    let rawPx = Number(this.data.placementPreviewX);
    let rawPy = Number(this.data.placementPreviewY);
    let page = this.data.placementCurrentPage;
    if (idx < 0 || !Number.isFinite(rawPx) || !Number.isFinite(rawPy) || rawPx < 0 || rawPy < 0) {
      this._placementSnapshot = null;
      this.setData({ placementVisible: false, placementAutoOpened: false });
      return;
    }
    let px = Math.max(0, Math.min(1, rawPx));
    let py = Math.max(0, Math.min(1, rawPy));
    let sigs = [...this.data.pendingSignatures];
    if (idx < sigs.length) {
      sigs[idx].positionX = px;
      sigs[idx].positionY = py;
      sigs[idx].page = page;
      sigs[idx].size = (this.data.placementSize || 100) / 100;
      sigs[idx].rotation = this.data.placementRotation || 0;
      sigs[idx].posText = this._computeSigPosText(sigs[idx]);
    }
    this._placementSnapshot = null; // 确认保存，清除快照
    this.setData({
      pendingSignatures: sigs,
      placementVisible: false,
      placementAutoOpened: false
    });
  },

  _getApprovalMaterialWarning(actionType, signatures) {
    const sigs = signatures || [];
    const hasSignature = sigs.some(function(s) { return s.signatureType === 'signature'; });
    const hasStamp = sigs.some(function(s) { return s.signatureType === 'stamp'; });
    if (actionType === 'sign' && !hasSignature) return localeCopy.copy_a6f8fa4809;
    if ((actionType === 'estamp' || actionType === 'stamp') && !hasStamp) return localeCopy.copy_472d3dfdab;
    if (actionType === 'either' && !hasSignature && !hasStamp) return signingCopy.eitherRequired;
    if (actionType === 'both') {
      if (!hasSignature && !hasStamp) return localeCopy.copy_448b029911;
      if (!hasSignature) return localeCopy.copy_a6f8fa4809;
      if (!hasStamp) return localeCopy.copy_472d3dfdab;
    }
    return '';
  },

  // Check if signature/stamp requirements are met and set warning
  updateApprovalWarning() {
    let actionType = this.data.activeApprovalStep ? this.data.activeApprovalStep.actionType : '';
    let warning = this._getApprovalMaterialWarning(actionType, this.data.pendingSignatures || []);
    if (warning !== this.data.approvalWarning) {
      this.setData({ approvalWarning: warning });
    }
  },

  // Toggle flow node detail expansion
  toggleFlowNode(e) {
    const key = e.currentTarget.dataset.nodeKey;
    if (!key || !this.data.flowTimeline.some(node => node._key === key && node.hasDetails)) return;
    const current = this.data.expandedNodeKey;
    this.setData({ expandedNodeKey: current === key ? '' : key });
  },

  selectDirectApprovalStep(e) {
    const id = e.currentTarget.dataset.id;
    if (!this.data.directApproving && !this.data.signingReadFailed && !this.data.loading && !this.data.approvalVisible) {
      this.activateDirectApprovalStep(this.data.directStepId === id ? '' : id);
    }
  },

  activateDirectApprovalStep(id) {
    const step = id ? this.data.directMaterialSteps.find(item => item.id === id) : this._ordinaryApprovalStep;
    this._signingDraft = step && (id || this.data.canApproveCurrentStep) ? this.openStepDraft(step, this.data.files, !!id) : null;
    this._signingStepId = this._signingDraft ? step.id : '';
    this._stampDirectoryAt = 0;
    this._preparedSigningPreview = null;
    const draft = this._signingDraft;
    this.setData({ directStepId: id, activeApprovalStep: step || null, activeApprovalStepId: step ? step.id : '',
      approvalComment: draft && draft.comment || '', designatedNextPersons: draft && draft.designatedNext || [],
      pendingSignatures: this.signingMaterialViews(), availableStamps: [], stampNotice: '', approvalWarning: '' });
    if (draft) signingAssets.warm(draft, this.data.files, []);
  },

  async submitDirectApproval() {
    const { directSteps, directMaterialSteps, files, submissionId } = this.data;
    if (this._pageActive === false || !directSteps.length || this.approvalInputsLocked() || this.data.approvalVisible) return;
    const plans = directMaterialSteps.map(step => {
      const draft = this.openStepDraft(step, files, true);
      return { step, draft, materials: materialsOfAuditDraft(draft) };
    });
    const requirements = { sign: signingCopy.signature, stamp: signingCopy.stamp, estamp: signingCopy.stamp,
      both: localeCopy.copy_a63d02480e, either: signingCopy.either };
    for (const item of plans) {
      const missing = missingAuditMaterial(item.step.actionType, files, item.materials);
      if (!missing) continue;
      if (this.data.directStepId !== item.step.id) this.activateDirectApprovalStep(item.step.id);
      this.setData({ directApprovalNotice: directApprovalCopy.audit.directApproveMissing
        .replace('{stepTitle}', item.step.stepText).replace('{requirement}', requirements[missing]) });
      return;
    }
    const request = orgSession.beginRequest(this, 'auditDirectApproval');
    const current = () => orgSession.isRequestCurrent(this, request) && this.data.submissionId === submissionId;
    this.setData({ directApproving: true, directApprovalNotice: '' });
    try {
      const answer = await new Promise(resolve => appToast.showModal({ title: directApprovalCopy.directApproveAction,
        content: directApprovalCopy.audit.directApproveConfirm, confirmText: directApprovalCopy.directApproveAction,
        success: resolve, fail: () => resolve({ confirm: false }) }));
      if (!answer.confirm || this._pageActive === false || !current()) return;
      for (const item of plans) {
        await inkHistory.prepareSignatureWidths(item.materials, files, (file, page) => signingAssets.preview(item.draft, file, page));
      }
      if (this._pageActive === false || !current()) return;
      const selectedStamp = plans.flatMap(item => item.materials).find(item => item.signatureType === 'stamp');
      const result = await callFunction({ name: 'directApproveSubmission', data: { submissionId, stepId: directSteps[0].id,
        comment: this.data.approvalComment, stampAssignmentId: selectedStamp ? selectedStamp.stampAssignmentId : '',
        stepMaterials: plans.map(item => ({ stepId: item.step.id, signatures: item.materials.map(auditMaterialInput) })) } })
        .catch(error => error);
      if (!current()) return;
      if (!result || result.status !== 'success') {
        return this.handleDecisionFailure(result, { request, submissionId, direct: true });
      }
      plans.forEach(item => { item.draft.locked = true; item.draft.pendingRead = true; });
      await this.readAfterDecision(result);
    } catch (error) {
      if (current()) this.setData({ directApprovalNotice: getErrorText(error, directApprovalCopy.directApproveChanged) });
    } finally { if (current()) this.setData({ directApproving: false }); }
  },

  // Direct approval from the inline approval card (no popup)
  async confirmApprovalDirect(e) {
    if (this.data.approvalVisible) return;
    return this.submitStepDecision(e.currentTarget.dataset.action);
  },

  async submitStepDecision(action) {
    if (this._pageActive === false || !this.ensureActiveAssignment()) return;
    if (this.approvalInputsLocked() || this.data.directStepId || (this._signingDraft && this._signingDraft.locked)) return;
    if (this.data.submission && !this.data.canApproveCurrentStep) return showActionIssue('forbidden');
    if (action !== 'approve' && action !== 'reject') return showActionIssue('invalid');
    const submissionId = this.data.submissionId;
    let stepId = this.data.activeApprovalStepId;
    const comment = this.data.approvalComment;
    const reason = this.data.rejectionReason;

    // Fallback: if activeApprovalStepId is not set, find the pending step from latest round
    if (!stepId) {
      let steps = this.data.steps || [];
      let submission = this.data.submission;
      if (submission && steps.length && submission.status === 'in_progress') {
        let maxRound = 0;
        for (let i = 0; i < steps.length; i++) maxRound = Math.max(maxRound, steps[i].round || 1);
        for (let i = 0; i < steps.length; i++) {
          if ((steps[i].round || 1) === maxRound &&
              steps[i].sortOrder === submission.currentStepIndex &&
              steps[i].status === 'pending') {
            stepId = steps[i].id;
            break;
          }
        }
      }
    }

    if (!stepId) {
      showShortToast(localeCopy.copy_29f31e5552);
      return;
    }
    if (action === 'reject' && !reason.trim()) {
      showShortToast(localeCopy.copy_3764af0483);
      return;
    }

    if (action === 'approve') {
      const actionType = this.data.activeApprovalStep ? this.data.activeApprovalStep.actionType : '';
      const warning = this._getApprovalMaterialWarning(actionType, this.data.pendingSignatures || []);
      if (warning) {
        this.setData({ approvalWarning: warning });
        showShortToast(warning);
        return;
      }
    }

    const request = orgSession.beginRequest(this, 'directApproval');
    const initialStepId = this.data.activeApprovalStepId;
    const current = () => orgSession.isRequestCurrent(this, request)
      && this.data.submissionId === submissionId && this.data.activeApprovalStepId === initialStepId;
    this.setData({ loading: true });
    try {
      let res;
      if (action === 'approve') {
        await inkHistory.prepareSignatureWidths(this.signingMaterials(), this.data.files,
          (file, page) => signingAssets.preview(this._signingDraft, file, page));
        if (this._pageActive === false || !current()
          || (this._signingDraft && this._signingDraft.locked)) return;
        let designatedPersons = [...new Set((this.data.designatedNextPersons || []).map(function(p) { return p.id; }))];
        let designatedAssignments = (this.data.designatedNextPersons || []).map(function(p) { return p.assignmentId; });
        let sigs = this.signingMaterials().map(function(s) {
          const material = {
            fileId: s.fileId,
            signatureType: s.signatureType,
            positionX: s.positionX,
            positionY: s.positionY,
            size: s.size || 1,
            ...(s.widthRatio == null ? {} : { widthRatio: s.widthRatio }),
            rotation: s.rotation || 0,
            page: s.page || 1
          };
          if (s.signatureType === 'stamp') {
            material.stampId = s.stampId;
          } else {
            material.imageData = s.imageData;
          }
          return material;
        });
        res = await callFunction({
          name: 'approveStep',
          data: {
            submissionId,
            stepId: stepId,
            comment: comment,
            signatures: sigs,
            designatedNextPersonIds: designatedPersons,
            designatedNextAssignmentIds: designatedAssignments
          }
        }).catch(error => error);
      } else {
        res = await callFunction({
          name: 'rejectStep',
          data: { submissionId, stepId, rejectionReason: reason }
        }).catch(error => error);
      }

      if (!current()) return;
      if (res && res.status === 'success') {
        await this.readAfterDecision(res);
      } else if (!uncertainAuditWrite(res) && ['forbidden', 'invalid_state', 'state_changed'].includes(res.status)) {
        this._rejectedDecision = { current, submissionId, step: this.data.steps.find(step => step.id === stepId),
          files: this.data.files, message: res.code && res.code !== res.status ? getErrorText(res, feedbackCopy.writeRejected) : '' };
        await this.loadDetail();
      } else {
        this.handleDecisionFailure(res, { request, submissionId, stepId, reason: action === 'reject' ? reason : '' });
      }
    } catch (err) {
      if (current() && this._pageActive !== false && !this.handleWorkContextFailure(err)) {
        showShortToast(getErrorText(err, feedbackCopy.writeRejected));
      }
    } finally {
      if (current() && this.data.loading) this.setData({ loading: false });
    }
  },

  readAfterDecision(result) {
    if (this._signingDraft) { this._signingDraft.locked = true; this._signingDraft.pendingRead = true; }
    this._approvalReplay = result.idempotent === true;
    this._rejectionEditor = null;
    this.setData({ pendingActionRead: true, approvalVisible: false, approvalAction: '', approvalStepId: '',
      approvalComment: '', rejectionReason: '', designatedNextPersons: [], nextStepInfo: null });
    require('../../../../utils/eventBus').emit('approval:done');
    return this.loadDetail();
  },

  showApprovalReplay() {
    if (this._pageActive === false) return;
    this._approvalReplay = false;
    if (this._approvalReplayTitle) {
      const title = this._approvalReplayTitle;
      this._approvalReplayTitle = '';
      return appToast.showModal({ title, content: localeCopy.approvalAlreadyHandled, showCancel: false });
    }
    showShortToast(localeCopy.approvalAlreadyHandled);
  },

  handleDecisionFailure(result, pending) {
    if (uncertainAuditWrite(result)) {
      // 只有写请求本身的回执不明才锁定，准备签署材料失败仍可修改。
      this._unverifiedDecision = pending;
      this._rejectionEditor = null;
      this.setData({ approvalVisible: false, approvalAction: '', approvalStepId: '', signingReadFailed: true,
        detailReadError: localeCopy.copy_0531ed9e78 });
      if (this._pageActive !== false) showShortToast(localeCopy.copy_0531ed9e78);
    } else if (this._pageActive !== false && !this.handleWorkContextFailure(result)) {
      if (pending.direct) this.setData({ directApprovalNotice: getErrorText(result, directApprovalCopy.directApproveChanged) });
      else showShortToast(getErrorText(result, feedbackCopy.writeRejected));
    }
  },

  // ═══════════════════════════════════════════════
  // Edit Mode (for draft/pending/rejected/withdrawn)
  // ═══════════════════════════════════════════════

  // Check if submission is editable
  isEditableStatus(status) {
    return status === 'draft' || status === 'pending' || status === 'rejected' || status === 'withdrawn';
  },

  // 撤回或驳回后，保存的修改在第 0 轮。历史轮次仅作展示，不能再拼入新流程。
  editableSubmissionSteps(steps = this.data.steps || []) {
    const drafts = steps.filter(isRevisionDraft);
    return drafts.length ? drafts : currentWorkflowSteps(steps);
  },

  reviewSubmissionEdit(result, steps, canEdit, check) {
    const d = this.data;
    const previous = d.submission;
    const latest = result.submission;
    const rejected = check && check.rejected;
    const closed = () => ({ patch: d.editMode ? this.closeEditPatch() : { latestRevision: null },
      notice: rejected ? localeCopy.submissionLocked : '' });
    if (!canEdit || !previous || previous.id !== latest.id) return closed();
    const staleResubmit = rejected && check.action === 'resubmit';
    if (staleResubmit && latest.status === 'draft') return { patch: { latestRevision: null }, notice: directApprovalCopy.directApproveChanged };
    if (!d.editMode && !staleResubmit) return { patch: { latestRevision: null } };

    const activeSteps = this.editableSubmissionSteps(steps);
    if (d.editMode) {
      // 新版仅凭这一次保存的回执收起草稿。版本变化也可能来自另一台设备。
      if (check && !rejected && check.editRequestId && result.editApplied === true) return closed();
      const changed = previous.status !== latest.status || previous.updatedAt !== latest.updatedAt
        || previous.title !== latest.title || previous.description !== latest.description
        || previous.type !== latest.type || previous.templateId !== latest.templateId
        || !sameSubmissionRows(d.files, result.files || [])
        || !sameSubmissionRows(this.editableSubmissionSteps(), activeSteps);
      if (!d.editConflict && !rejected) {
        if (!this._draftVersion) return changed ? closed() : { patch: {} };
        if (!changed && this._draftVersion === result.editVersion) return { patch: {} };
      }
    }

    const latestRevision = readOnlyRevision(activeSteps);
    if (staleResubmit) return { patch: { latestRevision }, notice: localeCopy.resubmitConflict };
    if (d.editConflict) return { patch: { latestRevision } };
    const localTemplate = d.flowTemplates.find(item => item.id === d.editTemplateId);
    const editConflict = {
      templateName: localTemplate && localTemplate.name || '',
      files: d.editFiles.concat(d.editNewFiles).map(file => file.fileName)
    };
    return { patch: { latestRevision, editConflict },
      notice: check && check.editRequestId ? localeCopy.editConflictUncertain : localeCopy.editConflict };
  },

  canReuseFirstDesignation(steps) {
    const submission = this.data.submission;
    if (submission.type !== 'template' || !steps.length) return false;
    if (isRevisionDraft(steps[0]) || submission.status === 'pending' || submission.status === 'draft') return true;
    // 主动撤回仅保留本轮的首步指定。驳回后再撤回、旧版接续均不得带回上一轮的指定。
    if (submission.status !== 'withdrawn' || Number(submission.previousRejectStepIndex) > 0) return false;
    return !steps.some(step => step.status === 'rejected' || Number(step.round) > Number(steps[0].round));
  },

  _getExistingTemplateStepOverrides(steps) {
    const firstStep = steps.find(step => Number(step.sortOrder) === 1 && step.allowApproverDesignation === true);
    if (!firstStep) return [];

    let conditions = [];
    try {
      conditions = firstStep.stepConditionsJson ? JSON.parse(firstStep.stepConditionsJson) : [];
    } catch (_) {
      conditions = [];
    }
    if (!Array.isArray(conditions)) return [];
    // 保留已保存的指定岗位，不能把模板原有的候选列表当成本次指定。
    conditions = conditions.filter(condition => condition && condition.designationOverride === true);
    if (!conditions.length) return [];

    const personHrIds = [];
    const assignmentIds = [];
    conditions.forEach(function(condition) {
      String(condition.personHrIds || '').split(',').map(function(id) { return id.trim(); })
        .filter(Boolean).forEach(function(id) {
          if (personHrIds.indexOf(id) < 0) personHrIds.push(id);
        });
      String(condition.assignmentIds || '').split(',').map(function(id) { return id.trim(); })
        .filter(Boolean).forEach(function(id) {
          if (assignmentIds.indexOf(id) < 0) assignmentIds.push(id);
        });
    });
    // 详情只给出已生效的指定人员姓名，不提供每个岗位对应的标签，不能按人和岗位的数组下标推断归属。
    const personHrNames = [];
    for (const fact of firstStep.conditionFacts || []) {
      if (fact.conditionType === 'person' && Array.isArray(fact.personNames)) {
        personHrNames.push(...fact.personNames.filter(name => typeof name === 'string' && name.trim()));
      }
    }
    return [{ stepIndex: 1, personHrIds, personHrNames, assignmentIds, assignmentViews: [] }];
  },

  submitterActionAllowed(action) {
    const d = this.data;
    if (d.loading || d.editConflict || d.detailReadError || d.pendingActionRead || d.signingReadFailed || d.directApproving
      || d.editUploading || d.editMode !== (action === 'save') || this._withdrawReview) return false;
    const withdraw = action === 'withdraw';
    if (!(withdraw ? d.canWithdrawSubmission : d.canUpdateSubmission)) {
      showActionIssue('forbidden');
      return false;
    }
    const status = d.submission && d.submission.status;
    if (withdraw ? status === 'in_progress' || status === 'rejected'
      : this.isEditableStatus(status) && (action !== 'resubmit' || status !== 'draft')) return true;
    showShortToast(withdraw || action === 'resubmit' ? directApprovalCopy.directApproveChanged : localeCopy.copy_92c9f0b2b4);
    return false;
  },

  enterEditMode() {
    if (!this.submitterActionAllowed('edit')) return;
    const submission = this.data.submission;
    const files = this.data.files || [];
    const steps = this.editableSubmissionSteps();

    // Load reference data if not loaded
    if (!this.data.allIdentities.length && !this.data.allDepartments.length) {
      this.loadReferenceData();
    }

    orgSession.beginRequest(this, 'editNewFiles');
    this._attachmentContents = null;
    this._draftVersion = this._submissionVersion;
    const existingTemplateOverrides = this.canReuseFirstDesignation(steps)
      ? this._getExistingTemplateStepOverrides(steps)
      : [];
    this.setData({
      editMode: true,
      ...(!this.data.hasSavedRevision && { latestRevision: null }),
      editTitle: submission.title || '',
      editDesc: submission.description || '',
      editType: submission.type || 'template',
      editTemplateId: submission.type === 'template' ? submission.templateId || '' : '',
      editStepCountText: localeCopy.stepCount(submission.type === 'ad_hoc' ? steps.length : 0),
      templatePreviewSteps: [],
      templateStepOverrides: existingTemplateOverrides,
      editSteps: submission.type === 'ad_hoc' ? numberPreviewSteps(steps.map(function(s) {
        return {
          name: s.stepName || s.name || '',
          approverType: s.approverType || 'identity',
          approverHrId: s.approverHrId || '',
          approverHrName: s.approverName || '',
          approverAssignmentId: s.approverAssignmentId || '',
          approverAssignmentLabel: s.approverAssignmentLabel || '',
          approverIdentityId: s.approverIdentityId || '',
          approverIdentityName: s.approverIdentityName || '',
          actionType: s.actionType || 'pass',
          scopeType: s.scopeType || 'all',
          scopeDepartmentId: s.scopeDepartmentId || '',
          scopeDepartmentName: s.scopeDepartmentName || '',
          scopeWorkGroupId: s.scopeWorkGroupId || '',
          scopeWorkGroupName: s.scopeWorkGroupName || '',
          stepConditionsJson: s.stepConditionsJson || null,
          conditionView: previewConditions(s)
        };
      })) : [],
      editFiles: files,
      editUploading: false,
      editNewFiles: []
    });
    if (this.data.editType === 'template') this.openEditTemplates();
  },

  closeEditPatch() {
    orgSession.beginRequest(this, 'editNewFiles');
    orgSession.beginRequest(this, 'availableTemplates');
    orgSession.beginRequest(this, 'templatePreview');
    this._retryFlowTemplates = null;
    this._retryTemplatePreview = null;
    this._attachmentContents = null;
    this._draftVersion = '';
    return { editMode: false, editConflict: null, editUploading: false, editNewFiles: [], editFiles: [], editSteps: [],
      flowTemplates: [], flowTemplatesState: 'idle', templatePreviewLoading: false,
      editTitle: '', editDesc: '', editTemplateId: '', templatePreviewSteps: [], templateStepOverrides: [],
      editStepEditorVisible: false, editPersonPickerVisible: false, personPickerVisible: false };
  },

  cancelEdit() {
    if (this.data.loading || !this.data.editMode || this.data.editConflict || this.data.detailReadError) return;
    this.setData(this.closeEditPatch());
  },

  async discardConflictDraft() {
    const conflict = this.data.editConflict;
    if (!conflict || this.data.loading || this._discardingDraft) return;
    const request = orgSession.beginRequest(this, 'discardDraft');
    this._discardingDraft = true;
    try {
      const answer = await appToast.showModal({
        title: localeCopy.discardDraftTitle, content: localeCopy.discardDraftConfirm,
        confirmText: localeCopy.discardDraft, cancelText: localeCopy.copy_06dbb49961
      });
      if (answer.confirm && this._pageActive !== false && this.data.editConflict === conflict
        && orgSession.isRequestCurrent(this, request)) this.setData(this.closeEditPatch());
    } finally {
      this._discardingDraft = false;
    }
  },

  onEditTitleInput(e) {
    if (this.data.loading || this.data.editConflict) return;
    this.setData({ editTitle: e.detail.value });
  },

  onEditDescInput(e) {
    if (this.data.loading || this.data.editConflict) return;
    this.setData({ editDesc: e.detail.value });
  },

  onEditTypeChange(e) {
    if (this.data.loading || this.data.editConflict || !this.data.editMode) return;
    const editType = e.currentTarget.dataset.type;
    const wasTemplate = this.data.editType === 'template';
    this.setData({ editType: editType });
    if (editType === 'template' && (wasTemplate || !this.data.templatePreviewSteps.length)) this.openEditTemplates();
  },

  openEditTemplates() {
    const d = this.data;
    if (d.flowTemplatesState === 'loading' || d.templatePreviewLoading) return;
    if (d.flowTemplatesState !== 'ready') return this.loadFlowTemplates();
    if (d.editTemplateId) this.loadTemplatePreview(d.editTemplateId, d.templateStepOverrides);
  },

  // ── Edit: Ad-hoc step editor ──

  openEditStepEditor() {
    if (this.data.loading || this.data.editConflict) return;
    this.setData({
      editStepEditorVisible: true,
      editStepForm: { name: '', approverType: 'identity', approverIdentityId: '', approverIdentityName: '', approverHrId: '', approverHrName: '', actionType: 'pass', scopeType: 'all', scopeDepartmentId: '', scopeDepartmentName: '', scopeWorkGroupId: '', scopeWorkGroupName: '' },
      editIdentityPickerScopeIndex: 0,
      editIdentityPickerDeptIndex: 0,
      editIdentityPickerWgIndex: 0,
      editIdentityPickerWgOptions: emptyGroupOptions(),
      editIdentityPickerIdentIndex: 0
    });
  },

  closeEditStepEditor() {
    this.setData({ editStepEditorVisible: false, editPersonPickerVisible: false });
  },

  onEditStepFieldInput(e) {
    const field = e.currentTarget.dataset.field;
    this.setData({ ['editStepForm.' + field]: e.detail.value });
  },

  onEditStepTypeChange(e) {
    let type = ['identity', 'specific_person'][e.detail.value] || 'identity';
    this.setData({
      'editStepForm.approverType': type,
      'editStepForm.approverIdentityId': '',
      'editStepForm.approverIdentityName': '',
      'editStepForm.approverHrId': '',
      'editStepForm.approverHrName': ''
    });
  },

  onEditActionTypeChange(e) {
    let val = ['pass', 'sign', 'estamp', 'both', 'either'][e.detail.value] || 'pass';
    this.setData({ 'editStepForm.actionType': val });
  },

  onEditIdentityScopeChange(e) { this.setData({ editIdentityPickerScopeIndex: parseInt(e.detail.value) }); },
  onEditIdentityDeptChange(e) { changeIdentityDepartment(this, 'editIdentityPicker', Number(e.detail.value)); },
  onEditIdentityWgChange(e) { this.setData({ editIdentityPickerWgIndex: parseInt(e.detail.value) }); },
  onEditIdentityIdentChange(e) { this.setData({ editIdentityPickerIdentIndex: parseInt(e.detail.value) }); },

  confirmEditIdentityStep() {
    let sf = this.data.editStepForm;
    let identities = this.data.allIdentities;
    let identIdx = this.data.editIdentityPickerIdentIndex;
    let identOpts = this.data.identityPickerIdentOptions;

    if (identIdx <= 0) { showShortToast(localeCopy.copy_d1856227b6); return; }
    let identName = identOpts[identIdx];
    let identity = identities.find(function(i) { return i.name === identName; });
    if (!identity) { showShortToast(localeCopy.copy_10d3269bb4); return; }

    const scope = identityScope(this.data, 'editIdentityPicker');
    if (!scope) return;

    const steps = [...this.data.editSteps];
    steps.push({
      name: (sf.name || '').trim(),
      approverType: 'identity',
      approverIdentityId: identity.id,
      approverIdentityName: identity.name,
      approverHrId: '',
      approverHrName: '',
      actionType: sf.actionType,
      ...scope
    });

    this.setData({
      editSteps: decorateAdHocSteps(steps),
      editStepCountText: localeCopy.stepCount(steps.length),
      editStepEditorVisible: false,
      editStepForm: { name: '', approverType: 'identity', approverIdentityId: '', approverIdentityName: '', approverHrId: '', approverHrName: '', actionType: 'pass', scopeType: 'all', scopeDepartmentId: '', scopeDepartmentName: '', scopeWorkGroupId: '', scopeWorkGroupName: '' }
    });
  },

  // ── Edit: Person picker ──

  async openEditPersonPicker() {
    if (this.data.loading || this.data.editConflict) return;
    if (!this.ensureActiveAssignment()) return;
    this.setData({
      editPersonPickerVisible: true,
      editPersonPickerLoading: true,
      allHrPersons: [],
      editPersonPickerDept: localeCopy.copy_31d4595959,
      editPersonPickerIdent: localeCopy.copy_31d4595959,
      editPersonPickerWg: localeCopy.copy_31d4595959,
      editPersonPickerKeyword: '',
      editPersonPickerSelectedIds: [],
      editPersonPickerSelectedList: [],
      editPersonPickerStepActionType: 'pass'
    });
    const persons = await this._loadEligibleApprovers({ all: true }, true);
    if (!persons) return;
    this._updatePersonPickerOptions(persons);
    this.setData({ allHrPersons: persons, editPersonPickerLoading: false });
    this.applyEditPersonPickerFilters();
  },

  closeEditPersonPicker() { this.setData({ editPersonPickerVisible: false, editPersonPickerLoading: false }); },

  confirmSharedEditPersonPicker(e) { this.applyApproverSelection(e, true); },

  onEditPersonPickerDeptChange(e) {
    let opts = this.data.personPickerDeptOpts;
    this.setData({ editPersonPickerDept: opts[parseInt(e.detail.value)] || localeCopy.copy_31d4595959 });
    this.applyEditPersonPickerFilters();
  },

  onEditPersonPickerIdentChange(e) {
    let opts = this.data.personPickerIdentOpts;
    this.setData({ editPersonPickerIdent: opts[parseInt(e.detail.value)] || localeCopy.copy_31d4595959 });
    this.applyEditPersonPickerFilters();
  },

  onEditPersonPickerWgChange(e) {
    let opts = this.data.personPickerWgOpts;
    this.setData({ editPersonPickerWg: opts[parseInt(e.detail.value)] || localeCopy.copy_31d4595959 });
    this.applyEditPersonPickerFilters();
  },

  onEditPersonPickerSearch(e) {
    this.setData({ editPersonPickerKeyword: e.detail.value });
    this.applyEditPersonPickerFilters();
  },

  applyEditPersonPickerFilters() {
    let list = [...this.data.allHrPersons];
    let dept = this.data.editPersonPickerDept;
    let ident = this.data.editPersonPickerIdent;
    let wg = this.data.editPersonPickerWg;
    let kw = (this.data.editPersonPickerKeyword || '').trim().toLowerCase();

    list = list.map(function(person) {
      return workContextView.filterCandidateAssignments(person, {
        department: dept === localeCopy.copy_31d4595959 ? '' : dept,
        identityCategory: ident === localeCopy.copy_31d4595959 ? '' : ident,
        workGroup: wg === localeCopy.copy_31d4595959 ? '' : wg,
        keyword: kw
      });
    }).filter(Boolean);

    let selectedIds = this.data.editPersonPickerSelectedIds;
    let candidates = this._decorateAssignmentSelection(list, selectedIds);
    let selectedList = this._selectedAssignmentViews(this.data.allHrPersons, selectedIds);

    this.setData({ editPersonPickerCandidates: candidates, editPersonPickerSelectedList: selectedList });
  },

  onEditPersonToggle(e) {
    let assignmentId = String(e.currentTarget.dataset.assignmentId || '');
    if (!assignmentId) return;
    let sel = [...this.data.editPersonPickerSelectedIds];
    let idx = sel.indexOf(assignmentId);
    if (idx >= 0) sel.splice(idx, 1); else sel.push(assignmentId);
    this.setData({ editPersonPickerSelectedIds: sel });
    this.applyEditPersonPickerFilters();
  },

  onEditPersonPickerActionTypeChange(e) {
    this.setData({ editPersonPickerStepActionType: ['pass', 'sign', 'estamp', 'both', 'either'][e.detail.value] || 'pass' });
  },

  confirmEditPersonPicker() {
    let selected = this.data.editPersonPickerSelectedList;
    if (!selected.length) { showShortToast(localeCopy.copy_b66608a15f); return; }
    let steps = [...this.data.editSteps];
    let actionType = this.data.editPersonPickerStepActionType;
    for (let i = 0; i < selected.length; i++) {
      let p = selected[i];
      steps.push({
        name: p.name + localeCopy.copy_c9695bb971,
        approverType: 'specific_person',
        approverHrId: p.id,
        approverHrName: p.name,
        approverAssignmentId: p.assignmentId,
        approverAssignmentLabel: p.assignmentLabel,
        roleTags: p.roleTags || [],
        approverIdentityId: '',
        approverIdentityName: '',
        actionType: actionType,
        conditions: [{
          conditionType: 'person',
          personHrIds: p.id,
          assignmentIds: p.assignmentId
        }]
      });
    }
    this.setData({ editSteps: decorateAdHocSteps(steps), editStepCountText: localeCopy.stepCount(steps.length), editPersonPickerVisible: false });
  },

  removeEditStep(e) {
    if (this.data.loading || this.data.editConflict) return;
    let idx = e.currentTarget.dataset.index;
    let steps = [...this.data.editSteps];
    steps.splice(idx, 1);
    this.setData({ editSteps: decorateAdHocSteps(steps), editStepCountText: localeCopy.stepCount(steps.length) });
  },

  // ── Edit: File management ──

  editChooseFile() {
    if (this.data.loading || this.data.editConflict || this.data.editUploading) return;
    const request = orgSession.beginRequest(this, 'editNewFiles');
    let that = this;
    inputFile({
      count: 3,
      type: 'file',
      success: function(res) { that.uploadEditFiles(res.tempFiles, request); }
    });
  },

  editChooseImage() {
    if (this.data.loading || this.data.editConflict || this.data.editUploading) return;
    const request = orgSession.beginRequest(this, 'editNewFiles');
    let that = this;
    inputFile({ type: 'image',
      count: 3,
      sizeType: ['original', 'compressed'],
      sourceType: ['album', 'camera'],
      success: function(res) {
        let tempFiles = res.tempFilePaths.map(function(p, i) {
          return { path: p, name: 'image_' + Date.now() + '_' + i + '.jpg', size: res.tempFiles ? (res.tempFiles[i] ? res.tempFiles[i].size : 0) : 0 };
        });
        that.uploadEditFiles(tempFiles, request);
      }
    });
  },

  uploadEditFiles(tempFiles, request) {
    if (this.data.editConflict) return;
    return this.addAuditAttachments(tempFiles, 'editNewFiles', 'editUploading', request);
  },

  removeEditFile(e) {
    if (this.data.loading || this.data.editConflict) return;
    let idx = e.currentTarget.dataset.index;
    let files = [...this.data.editFiles];
    files.splice(idx, 1);
    this.setData({ editFiles: files });
  },

  removeEditNewFile(e) {
    if (this.data.loading || this.data.editConflict) return;
    let idx = e.currentTarget.dataset.index;
    let files = [...this.data.editNewFiles];
    const removed = files.splice(idx, 1)[0];
    if (removed && this._attachmentContents) delete this._attachmentContents[removed.fileId];
    this.setData({ editNewFiles: files });
  },

  // 请求和权威详情回读共用同一把锁。编辑中不能直接提交旧版本。
  async writeSubmission(request, action, operation, unknownText, version) {
    const current = () => orgSession.isRequestCurrent(this, request);
    if (!this.data.loading) this.setData({ loading: true });
    let result;
    try {
      result = await operation();
    } catch (error) {
      result = error;
    }
    if (!current()) return;
    if (result && result.status === 'success') {
      this.setData({ ...this.closeEditPatch(), pendingActionRead: true,
        canUpdateSubmission: false, canWithdrawSubmission: false });
      if (action === 'resubmit') {
        this._resubmittedRound = this.data.steps.reduce((round, step) => Math.max(round, Number(step.round) || 1), 1);
      }
      if (action === 'withdraw') {
        wx.navigateBack({ fail: () => { if (current()) this.loadDetail(); } });
        return;
      }
      await this.loadDetail();
      return;
    }
    if (uncertainAuditWrite(result)) {
      if (version && version.editRequestId) this._editCheck = version;
      this._submitterReadError = unknownText;
      this.setData({ loading: false, signingReadFailed: true, detailReadError: unknownText });
      if (this._pageActive !== false) showShortToast(unknownText);
      return;
    }
    if (version && version.editVersion && result.status === 'state_changed') {
      this._editCheck = { action, rejected: true };
      this._submitterReadError = localeCopy.conflictReadFailed;
      return this.loadDetail();
    }
    this.setData({ loading: false });
    if (this.handleWorkContextFailure(result)) return;
    if (result.status === 'first_approver_unavailable' && (action === 'save' || action === 'resubmit')) {
      return showShortToast(action === 'save' ? signingCopy.saveApproverUnavailable : signingCopy.resubmitApproverUnavailable);
    }
    if (action === 'resubmit' && result.status === 'original_required') {
      const files = this.data.files || [];
      const index = files.findIndex(file => result.originalFileId && file.id === result.originalFileId);
      const name = index >= 0 && files[index].fileName;
      return showShortToast(name
        ? signingCopy.missingOriginalFile.replace('{0}', index + 1).replace('{1}', () => name)
        : signingCopy.originalRequired);
    }
    showShortToast(getErrorText(result, feedbackCopy.writeRejected));
    if (['invalid_state', 'state_changed', 'forbidden', 'not_found'].includes(result.status)) {
      await this.loadDetail();
    }
  },

  templateOverridesForWrite(rows = []) {
    return rows.filter(item => item.personHrIds && item.personHrIds.length && item.assignmentIds && item.assignmentIds.length)
      .map(({ stepIndex, personHrIds, assignmentIds }) => ({
        stepIndex, personHrIds: personHrIds.slice(), assignmentIds: assignmentIds.slice()
      }));
  },

  async saveEdit() {
    if (!this.submitterActionAllowed('save') || !this.ensureActiveAssignment()) return;
    const title = this.data.editTitle.trim();
    if (!title) { showShortToast(localeCopy.copy_b99e01d38c); return; }
    if (!this.validateSubmissionFlow(this.data.editType, this.data.editTemplateId, this.data.editSteps)) return;
    const request = orgSession.beginRequest(this, 'submitterAction');
    const version = this._draftVersion ? { editVersion: this._draftVersion, editRequestId: 'audit-edit-' + createRequestId() } : {};
    this.setData({ loading: true });
    try {
      // Upload new files first
      let serverNewFiles = [];
      let editNewFiles = this.data.editNewFiles;
      for (let i = 0; i < editNewFiles.length; i++) {
        let uf = editNewFiles[i];
        let uploadRes = await callFunction({
          name: 'uploadAuditFile',
          data: { fileBase64: (this._attachmentContents && this._attachmentContents[uf.fileId]) || uf.base64, fileName: uf.fileName, mimeType: uf.mimeType }
        });
        if (!orgSession.isRequestCurrent(this, request)) return;
        if (uploadRes.status === 'success') {
          serverNewFiles.push({
            fileId: uploadRes.fileId, fileName: uploadRes.fileName,
            mimeType: uploadRes.mimeType, fileSize: uploadRes.fileSize,
            fileHash: uploadRes.fileHash,
            fileToken: uploadRes.fileToken
          });
        } else {
          throw new Error(uploadRes.message || localeCopy.copy_060a64d6e7);
        }
      }

      // Build steps data
      let stepsData = null;
      if (this.data.editType === 'ad_hoc' && this.data.editSteps.length) {
        stepsData = this.data.editSteps.map(function(s) {
          let conditions = Array.isArray(s.conditions) ? s.conditions : [];
          if (!conditions.length && s.stepConditionsJson) {
            try {
              const parsed = JSON.parse(s.stepConditionsJson);
              if (Array.isArray(parsed)) conditions = parsed;
            } catch (_) {}
          }
          return {
            name: s.name || '',
            approverType: s.approverType,
            approverIdentityId: s.approverIdentityId || '',
            approverHrId: s.approverHrId || '',
            approverAssignmentId: s.approverAssignmentId || '',
            actionType: s.actionType || 'pass',
            scopeType: s.scopeType || 'all',
            scopeDepartmentId: s.scopeDepartmentId || '',
            scopeWorkGroupId: s.scopeWorkGroupId || '',
            conditions: conditions
          };
        });
      }

      const retainedFileIds = (this.data.editFiles || []).map(function(file) {
        return file.id || file.fileId || '';
      }).filter(Boolean);
      if (retainedFileIds.length + serverNewFiles.length < 1) {
        this.setData({ loading: false });
        showShortToast(localeCopy.copy_88218650ba);
        return;
      }
      const stepOverrides = this.data.editType === 'template'
        ? this.templateOverridesForWrite(this.data.templateStepOverrides)
        : [];
      return this.writeSubmission(request, 'save', () => callFunction({
        name: 'updateAuditSubmission',
        data: {
          submissionId: this.data.submissionId, title, description: this.data.editDesc,
          type: this.data.editType, templateId: this.data.editType === 'template' ? this.data.editTemplateId : '',
          stepOverrides, steps: stepsData, files: serverNewFiles, retainedFileIds, ...version
        }
      }), localeCopy.copy_215e3c57da, version);
    } catch (error) {
      if (!orgSession.isRequestCurrent(this, request)) return;
      this.setData({ loading: false });
      if (!this.handleWorkContextFailure(error)) showShortToast(getErrorText(error, localeCopy.copy_060a64d6e7));
    }
  },

  async resubmit() {
    if (!this.submitterActionAllowed('resubmit') || !this.ensureActiveAssignment()) return;
    const request = orgSession.beginRequest(this, 'submitterAction');
    const version = this._submissionVersion ? { editVersion: this._submissionVersion } : {};
    const steps = this.editableSubmissionSteps();
    const stepOverrides = this.canReuseFirstDesignation(steps)
      ? this.templateOverridesForWrite(this._getExistingTemplateStepOverrides(steps)) : [];
    return this.writeSubmission(request, 'resubmit', () => callFunction({
      name: 'resubmitAudit', data: { submissionId: this.data.submissionId, stepOverrides, ...version }
    }), localeCopy.copy_e6f444764d, version);
  },

  // ── File preview ──
  previewFile(e) {
    const fileId = e.currentTarget.dataset.fileId;
    const fileName = e.currentTarget.dataset.fileName || '';
    if (!fileId) return;
    openAuditFile({ fileId: fileId, fileName: fileName });
  },

  withdraw() {
    if (!this.submitterActionAllowed('withdraw') || !this.ensureActiveAssignment()) return;
    const request = orgSession.beginRequest(this, 'submitterAction');
    this._withdrawReview = request;
    appToast.showModal({
      title: localeCopy.copy_9a766011a1,
      content: localeCopy.copy_68e750360c,
      success: modalRes => {
        if (this._withdrawReview !== request) return;
        this._withdrawReview = null;
        if (!modalRes.confirm || !orgSession.isRequestCurrent(this, request)
          || !this.submitterActionAllowed('withdraw')) return;
        return this.writeSubmission(request, 'withdraw', () => callFunction({
          name: 'withdrawSubmission', data: { submissionId: this.data.submissionId }
        }), localeCopy.copy_14ebfed982);
      },
      fail: () => { if (this._withdrawReview === request) this._withdrawReview = null; }
    });
  }
});
