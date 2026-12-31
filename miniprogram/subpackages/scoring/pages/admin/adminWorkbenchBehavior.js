const { pageKeyboardBehavior } = require('../../../../utils/pageKeyboard');
const appToast = require('../../../../utils/appToast');
const generatedLocaleCopy = require('../../../../locales/zh-CN/generated/subpackages/scoring/pages/admin/admin');
const personnelLocaleCopy = require('../../../../locales/zh-CN/adminPersonnel');
const controlLayoutCopy = require('../../../../locales/zh-CN/controlLayout');
const localeCopy = Object.freeze(Object.assign({}, generatedLocaleCopy, personnelLocaleCopy));
const { format: localeFormat } = require('../../../../locales/runtime');
// 认证码有效期由管理员手动选择，最小 1 天（24 小时）、最大 7 天（168 小时），
// 与服务端的取值范围一致；默认 2 天（48 小时）。
const VERIFICATION_CODE_VALIDITY_DAYS = [1, 2, 3, 4, 5, 6, 7];
const DEFAULT_VERIFICATION_CODE_VALIDITY_INDEX = 1;
const verificationCodeValidityOptions = Object.freeze(
  VERIFICATION_CODE_VALIDITY_DAYS.map((days) => localeFormat(localeCopy.verificationCodeValidityDays, [days]))
);
const { callFunction } = require('../../../../utils/api');
const eventBus = require('../../../../utils/eventBus');
const orgSession = require('../../../../utils/orgSession');
const authContext = require('../../../../utils/authContext');
const adminPermissions = require('../../../../utils/adminPermissions');
const { readPersonalDirectory } = require('../../../../utils/objectiveDirectory');
const authorizationCopy = require('../../../../locales/zh-CN/authorization');
const { readCurrentAuthorizationAccess } = require('../../../../utils/authorizationAccess');
const { navigateToTrustedRoute } = require('../../../../utils/trustedNavigation');
const utils = require('./modules/adminUtils');
const { getNavigationBarMetrics } = require('../../../../utils/navigationBarMetrics');
const { TAB_LIST, TIMEZONE_OPTIONS, RULE_SCOPE_OPTIONS, VIEW_SCOPE_OPTIONS, VIEW_SCOPE_LABEL_MAP, RULE_SCOPE_LABEL_MAP, PROFILE_EDIT_MODE_OPTIONS, PROFILE_FIELD_TYPE_OPTIONS, NUMBER_RULE_OPTIONS, emptyActivityForm, emptyTemplateForm, emptyRuleForm, emptyHrForm, emptyDepartmentForm, emptyWorkGroupForm, emptyIdentityForm, emptyAdminForm, emptyHrProfileTemplateForm, emptyRuleFilters, emptyHrProfileFilters, emptyHrProfileFilterOptions, emptyResultFilters, buildRuleListItem, buildRuleFilterOptions, filterRuleList, getScopeLabel, normalizeRuleFilters, createSelectedRuleIdMap, markSelectedRules, getProgressColor, buildProgressFillStyle, toNumber, clampNumber, formatScoreFixed3, applyHrProfileFilters } = utils;

const sharedApi = require('./modules/sharedApi');
const activityBehavior = require('./modules/activityBehavior');
const templateBehavior = require('./modules/templateBehavior');
const ruleBehavior = require('./modules/ruleBehavior');
const resultBehavior = require('./modules/resultBehavior');
const hrInfoBehavior = require('./modules/hrInfoBehavior');
const departmentBehavior = require('./modules/departmentBehavior');
const workGroupBehavior = require('./modules/workGroupBehavior');
const identityBehavior = require('./modules/identityBehavior');
const adminManagementBehavior = require('./modules/adminManagementBehavior');
const settingsBehavior = require('./modules/settingsBehavior');
const publicationBehavior = require('./modules/publicationBehavior');
const auditBehavior = require('./modules/auditBehavior');
const stampGrantBehavior = require('./modules/stampGrantBehavior');
const authPersonnelBehavior = require('./modules/authPersonnelBehavior');
const dictionaryFeedbackBehavior = require('./modules/dictionaryFeedbackBehavior');
const hrProfileMigrationBehavior = require('./modules/hrProfileMigrationBehavior');
const migrationCopy = require('../../../../locales/zh-CN/hrProfileMigration');
const { dialogKeyboardBehavior } = require('../../../../utils/dialogKeyboard');

// 选择图片时微信会临时隐藏页面。移除读取到的目录、详情与名单，保留当前上传表单。
function emptyAuditDirectories() {
  return {
    auditFlowTemplates: [], auditTemplateLoadError: '', auditTemplateDirectoryReady: false, auditTemplateDirectoryError: '',
    auditSubmissions: [], auditSubmissionDetail: null, auditSubmissionDetailVisible: false,
    stamps: [], stampLoadError: '',
    stampGrantVisible: false, stampGrantId: '', stampGrantContext: '', stampGrantOptions: [],
    stampGrantValue: [], stampGrantLoading: false, stampGrantSaving: false, stampGrantError: ''
  };
}

// 统一授权的公示页有独立目录，旧授权的公示仍依赖组织字典。
function needsScoringDirectory(tab, authorizationEnforced) {
  return ['activities', 'templates', 'rules', 'results'].includes(tab)
    || (tab === 'publications' && authorizationEnforced === false);
}

// 首次进入和切页共用同一条读取路径。规则接口带回该活动可选的模板摘要，
// 完整题目只供模板编辑使用。旧授权的规则编辑仍需先取得独立目录。
async function loadScoringTab(page, tab, reuseExisting = false) {
  if (tab === 'activities') return page.loadActivityList();
  if (tab === 'templates') return page.loadTemplateList();
  if (tab === 'rules' && !page.data.subjectiveAvailable) return;
  const run = page._tabRun;
  const session = orgSession.getSnapshot();
  const key = page._bootstrapKey;
  const current = () => page._pageVisible !== false && page._tabRun === run && page.data.activeTab === tab
    && key === page._bootstrapKey && orgSession.isCurrent(session);
  const activities = tab === 'publications' ? null : page.loadActivityList();
  if (page.data.authorizationEnforced === false) {
    const reads = [activities, page.loadDepartmentList(), page.loadIdentityList()];
    if (tab === 'rules') reads.push(page.loadTemplateList());
    await Promise.all(reads);
    if (!current()) return;
    await page.loadWorkGroupList();
  } else {
    await activities;
  }
  if (!current()) return;
  if (tab === 'rules') return page.loadRuleList();
  if (tab === 'publications') return page.loadPublicationActivityOptions();
  return page.loadScoreResults({ reuseExisting });
}

module.exports = Behavior({
  behaviors: [require('../../../../utils/operationEvents').use('closeContextSwitchGuard goPortal objectiveRuleAction retryPermissionLoad showCsvSampleValue switchHrInfoMode switchTab'),
    pageKeyboardBehavior,
    sharedApi,
    dialogKeyboardBehavior,
    dictionaryFeedbackBehavior,
    activityBehavior,
    templateBehavior,
    ruleBehavior,
    resultBehavior,
    hrInfoBehavior,
    departmentBehavior,
    workGroupBehavior,
    identityBehavior,
    adminManagementBehavior,
    settingsBehavior,
    publicationBehavior,
    auditBehavior,
    stampGrantBehavior,
    authPersonnelBehavior,
    hrProfileMigrationBehavior,
  ],
  data: {
    embeddedWorkbench: false,
    directoryCopy: require('../../../../locales/zh-CN/contactDirectory'),
    directoryPickerVisible: false,
    directoryBusy: false,
    canManageDirectory: false,
    navigationTitle: localeCopy.pageTitle(localeCopy.copy_33a502217d),
    navTopPx: 0,
    controlLayoutCopy,
    localeCopy,
    migrationCopy,
    user: null,
    hasPermission: false,
    permissionChecked: false,
    permissionNotice: '',
    authorizationEnforced: false,
    actionCapabilities: {},
    heroTone: 'admin',
    managedDepartmentList: [],
    managedIdentityList: [],
    managedWorkGroupList: [],
    isSuperAdmin: false,
    canManageAdmins: false,
    canExportScoreResults: false,
    verificationCodeValidityOptions,
    verificationCodeValidityIndex: DEFAULT_VERIFICATION_CODE_VALIDITY_INDEX,
    verificationCodeHours: VERIFICATION_CODE_VALIDITY_DAYS[DEFAULT_VERIFICATION_CODE_VALIDITY_INDEX] * 24,
    canRevokeScoreRecords: false,
    canManageHrPeople: false,
    canDeleteHrPeople: false,
    canImportHr: false,
    canReviewHrProfile: false,
    canBrowseHrInfo: false,
    canManageHrProfileTemplates: false,
    canSelectHrProfileTemplate: false,
    canReadHrProfileApplicability: false,
    canVerifyIdentity: false,
    canReadAuthGovernance: false,
    canEditAuthPolicy: false,
    canRecoverAccounts: false,
    canGlobalAccountManage: false,
    canManageAuthPolicy: false,
    canReadAdmins: false,
    canWriteAdmins: false,
    hrInfoMode: 'profiles',
    hrInfoModes: [],
    canUseHrProfiles: false,
    activeTab: utils.TAB_LIST[0],
    visibleTabs: [],
    subAppLabel: '',
    subjectiveAvailable: false,
    objectiveEditing: false,
    objectiveCategories: [],
    objectiveByRule: {},
    objectiveReady: false,
    rulesLoadedFor: '',
    objectiveCopy: require('../../../../locales/zh-CN/objectiveScoring'),
    tabLabels: {
      activities: localeCopy.copy_5aa4cb13ec, templates: localeCopy.copy_5a49161fd7,
      rules: localeCopy.copy_9ad6311419, results: localeCopy.scoringResultsTab, publications: localeCopy.scoringPublicationTab,
      hrInfo: localeCopy.copy_166a418985, hrTemplates: localeCopy.copy_a0d495faa0, departments: localeCopy.copy_c15260b37c,
      workGroups: localeCopy.copy_303b7a8611, identities: localeCopy.copy_38f7aca35c, assignmentNatures: localeCopy.hrAssignmentNature,
      admins: localeCopy.copy_72d3c6f7c2, settings: localeCopy.copy_a8792b30e7,
      auditTemplates: localeCopy.copy_7312ee863e, auditStamps: localeCopy.copy_8ef1f4695c,
      auditSubmissions: localeCopy.copy_be547ba4c7, auditVerification: localeCopy.copy_e68b797796
    },
    objectiveBusy: false,
    objectivePickerVisible: false,
    objectivePending: false,
    scoringWorkspace: false,
    hrWorkspace: false,
    loadingMap: {},
    organizationList: [],
    canReadOrganizations: false,
    canRenameOwnOrganization: false,
    currentOrganizationId: null,
    currentOrganizationName: '',
    systemDefaultOrganizationId: null,
    systemDefaultOrganizationName: '',
    orgFormVisible: false,
    contextSwitchGuardVisible: false,
    orgFormData: { name: '' },
    scopeOptions: utils.RULE_SCOPE_OPTIONS,
    profileEditModeOptions: utils.PROFILE_EDIT_MODE_OPTIONS,
    profileFieldTypeOptions: utils.PROFILE_FIELD_TYPE_OPTIONS,
    numberRuleOptions: utils.NUMBER_RULE_OPTIONS,
    adminLevelOptions: [localeCopy.copy_fd31650797],
    adminLevelValues: ['admin'],
    activityVisibilityDictionaries:{},activityVisibilityLoading:false,activityVisibilityFailed:false,activityForm: emptyActivityForm(),activityVisibilityValue:[],activityCandidates:[],activityVisiblePeople:[],activitySourcePicker:false,activitySourceObjects:[],activitySourceTypes:[],activitySourceValue:[],activitySourceLoading:false,
    activityList: [], activityListNotice: '',
    currentActivityTargetKind:'person',currentActivityObjects:[],currentActivityId: '',
    currentActivityName: '',
    templateForm: emptyTemplateForm(),
    templateList: [],
    ruleTemplateList: [],
    ruleForm: emptyRuleForm(true),rulePickingTarget:false,ruleWorkGroups:[],ruleTargetPeople:[],ruleScorerRows:[],ruleTargetRows:[],ruleTargetSummaries:[],ruleScorerPicker:false,ruleObjectPicker:false,ruleScorerValue:[],ruleObjectValue:[],ruleAssignments:[],ruleObjects:[],ruleScorerOptions:[],ruleScorerPeople:[],ruleObjectOptions:[],ruleObjectNames:[],ruleGroupSummary:'',
    draggingClauseTemplateIndex: -1,
    dragActive: false,
    // 弹窗标志位清单：键盘守卫在页面卸载时统一复位，避免 page-meta 的
    // overflow:hidden 被泄漏的标志位永久锁住（与 admin.wxml 的 page-style 保持一致）。
    dialogLockKeys: [
      'activityVisibilityPicker','activitySourcePicker','ruleScorerPicker','ruleObjectPicker',
      'adminCandidatePickerVisible',
      'directoryPickerVisible',
      'dragActive',
      'showTemplateCsvDialog',
      'showHrTemplateEditor',
      'hrProfileExportVisible',
      'hrTemplateSwitchVisible',
      'hrTemplateSwitchBlockVisible',
      'crossOrgMigrationVisible',
      'showHrPersonDetail',
      'hrPermanentDeletionVisible',
      'profileRejectVisible',
      'personCorrectionVisible',
      'showCsvMappingDialog',
      'showHrImportPreview',
      'showValidationErrors',
      'auditTemplateStepEditorVisible',
      'auditStarterConditionEditorVisible',
      'auditSubmissionDetailVisible',
      'auditMultiPickerVisible',
      'auditPersonnelPickerVisible',
      'auditAssignmentPickerVisible',
      'showDesignationPicker',
      'orgFormVisible',
      'scorerTargetPopupVisible',
      'recordDetailPopupVisible',
      'contextSwitchGuardVisible',
      'identityActionConfirmVisible',
      'adminDeleteConfirmVisible',
      'showAuthCodeDialog',
      'showAuthRecoveryDialog',
      'authMemberConfirmVisible',
      'stampGrantVisible',
      'dictionaryUsageDialog.visible'
    ],
    draggingQuestionIndex: -1,
    dragInsertIndex: -1,
    dragGhostTop: 0,
    dragGhostLeft: 0,
    dragGhostWidth: 0,
    dragGhostVisible: false,
    dragTemplateInsertIndex: -1,
    dragTemplateGhostTop: 0,
    dragTemplateGhostLeft: 0,
    dragTemplateGhostWidth: 0,
    dragTemplateGhostVisible: false,
    templateConfigScrollTop: 0,
    clauseTemplateInlineEditIndex: -1,
    expandedQuestionIndex: -1,
    questionFocusIndex: -1,
    templateQuestionScrollInto: '',
    templateQuestionScrollTop: 0,
    questionInputValues: {},
    questionValidationErrors: {},
    // Template CSV import
    showTemplateCsvDialog: false,
    templateCsvHeaders: [],
    templateCsvSamples: [],
    templateCsvMapping: {},
    templateCsvFullRows: [],
    templateCsvReplaceMode: true,
    templateCsvImportRows: [],
    templateCsvImportMappingLabels: [],
    ruleList: [],
    ruleListView: [],
    selectedRuleIds: [],
    selectedRuleIdMap: {},
    visibleRuleAllSelected: false,
    ruleFilters: emptyRuleFilters(),
    ruleFilterOptions: {
      departments: [localeCopy.copy_31d4595959],
      identities: [localeCopy.copy_31d4595959]
    },
    resultFilters: emptyResultFilters(),
    resultFilterOptions: {
      departments: [localeCopy.copy_31d4595959],
      identities: [localeCopy.copy_31d4595959],
      workGroups: [{ label: localeCopy.copy_31d4595959, value: localeCopy.copy_31d4595959, departmentName: '' }]
    },
    resultViewOptions: [
      { value: 'overview', label: localeCopy.copy_a6f7e5f124 },
      { value: 'completion', label: localeCopy.copy_9d954432df }
    ],
    resultViewLabel: localeCopy.copy_a6f7e5f124,
    resultSortOptions: [
      { value: 'score_desc', label: localeCopy.copy_60c630a885 },
      { value: 'name_asc', label: localeCopy.copy_99f2be3030 },
      { value: 'department_asc', label: localeCopy.copy_d379421477 },
      { value: 'workGroup_asc', label: localeCopy.copy_8438adbb77 }
    ],
    resultSortLabel: localeCopy.copy_60c630a885,
    resultPagination: {
      overview: { page: 0, pageSize: 0, hasMore: true, total: 0 },
      calculation: { page: 0, pageSize: 0, hasMore: true, total: 0 },
      detail: { page: 0, pageSize: 0, hasMore: true, total: 0 },
      completion: { page: 0, pageSize: 0, hasMore: true, total: 0 },
      records: { page: 0, pageSize: 0, hasMore: true, total: 0 }
    },
    // 完整总览只留在页面实例，视图按批接收可见行。
    resultOverviewTotal: 0,
    resultOverviewRenderedCount: 0,
    scoreResultsRaw: {
      calculationRows: [],
      detailRows: [],
      recordRows: [],
      scorerCompletionRows: [],
      completionBoards: {
        departments: []
      },
      stats: {}
    },
    scoreResultsView: {
      overviewVisibleRows: [],
      calculationRows: [],
      detailRows: [],
      recordRows: [],
      scorerCompletionRows: [],
      completionBoards: {
        departments: [],
        identities: [],
        workGroups: []
      }
    },
    selectedResultTarget: null,
    targetRecordRows: [],
    targetRecordLoading: false,
    recordDetailPopupVisible: false,
    recordDetail: null,
    expandedScoreLabelMap: {},
    selectedCompletionDepartment: '',
    departmentScorerRows: [],
    departmentScorerLoading: false,
    scorerTargetPopupVisible: false,
    scorerTargetPopupTitle: '',
    scorerTargetPopupLoading: false,
    scorerTargetPopupRows: [],
    hrProfileTemplateForm: emptyHrProfileTemplateForm(),
    hrProfileFilters: emptyHrProfileFilters(),
    hrProfileFilterOptions: emptyHrProfileFilterOptions(),
    hrProfileAdvancedFiltersVisible: false,
    hrProfileActiveFilterChips: [],
    hrProfileSearchFieldIndex: 0,
    hrProfileSortIndex: 0,
    hrProfileRows: [],
    hrDirectoryBoard: null,
    hrDirectoryComplete: false,
    hrDirectoryHasMembers: false,
    hrDirectoryRetry: false,
    hrProfileResultCount: 0,
    hrProfileResultSummary: '',
    hrProfileVisibleCount: 0,
    hrProfileHasMore: false,
    hrProfileFields: [],
    hrGovernanceUnavailable: false,
    hrProfileExportVisible: false,
    hrProfileExportColumns: [],
    hrProfileExportSelectedCount: 0,
    hrProfileExportFormat: 'xlsx',
    hrProfileTemplateList: [],
    activeHrProfileSnapshot: null,
    showHrTemplateEditor: false,
    hrTemplateSwitchVisible: false,
    hrTemplateSwitchTarget: null,
    hrTemplateSwitchSources: [],
    hrTemplateSwitchToken: '',
    hrTemplateSwitchSummary: null,
    hrTemplateSwitchBlockVisible: false,
    hrTemplateSwitchBlockReport: null,
    crossOrgMigrationVisible: false,
    crossOrgMigrationLoading: false,
    crossOrgMigrationSubmitting: false,
    canDirectCrossOrgMigration: false,
    crossOrgMigrationOrgs: [],
    crossOrgMigrationMembers: [],
    crossOrgMigrationSelectedMembers: [],
    crossOrgMigrationSourceOrgId: '',
    crossOrgMigrationSourceFields: [],
    crossOrgMigrationTargetFields: [],
    crossOrgMigrationFieldPlan: [],
    crossOrgMigrationReport: [],
    crossOrgMigrationConflicts: [],
    crossOrgMigrationToken: '',
    crossOrgMigrationSummary: null,
    crossOrgMigrationSourceIndex: 0,
    crossOrgMigrationSourceOrgName: '',
    crossOrgMyRequests: [],
    crossOrgPendingRequests: [],
    personOrgProfiles: [],
    personOrgProfilesLoading: false,
    personOrgProfilesPersonId: '',
    otherOrgProfileGroups: [],
    currentOrgName: '',
    orgProfileCurrentExpanded: true,
    showHrPersonDetail: false,
    detailHrId: '',
    detailHrProfile: null,
    detailHrGovernance: null,
    detailHrTemplate: null,
    detailHrValues: {},
    detailWorkGroupOptions: [],
    detailDepartmentValue: 0,
    detailIdentityValue: 0,
    detailWorkGroupValue: 0,
    detailFieldValues: {},
    detailFieldDates: {},
    detailFieldDateTexts: {},
    detailFieldDateTimes: {},
    detailHrPendingValues: {},
    detailHrAuditStatus: '',
    detailHrAuditStatusText: '',
    detailHrRejectionReason: '',
    detailHrHasPending: false,
    detailHrMembershipStatus: '',
    detailHrReadOnly: false,
    detailHrJoinedAtText: '',
    detailHrLeftAtText: '',
    detailHrComparisonRows: [],
    detailHrHistoricalFields: [],
    detailHrReviewHistory: [],
    hrPermanentDeletionVisible: false,
    hrPermanentDeletionScope: 'membership',
    hrPermanentDeletionTarget: null,
    hrPermanentDeletionPreview: null,
    hrPermanentDeletionResult: null,
    hrPermanentDeletionBlockers: [],
    hrPermanentDeletionCleanup: [],
    hrPermanentDeletionRules: [],
    hrPermanentDeletionCleanupAccepted: false,
    hrPermanentDeletionCanForce: false,
    hrPermanentDeletionForceAccepted: false,
    hrPermanentDeletionConfirmation: '',
    hrPermanentDeletionLoading: false,
    loadingDetailHr: false,
    savingDetailHr: false,
    membershipAssignmentList: [],
    personIdentityOrganizations: [],
    globalAdminIdentities: [],
    identityManagementOrganizationId: '',
    canAddGlobalSuperAdmin: false,
    membershipAssignmentFormVisible: false,
    membershipAssignmentForm: {},
    assignmentNatureCanCreate: false,
    assignmentNatureEditing: false,
    assignmentNatureName: '',
    assignmentNatureSavedId: '',
    assignmentNatureBusy: false,
    assignmentNatureNotice: '',
    assignmentDepartmentOptions: [],
    assignmentIdentityOptions: [],
    detailScrollTarget: '',
    assignmentKindOptions: [localeCopy.copy_1acba00634, localeCopy.copy_8b397940d8, localeCopy.copy_71a5b74266],
    assignmentKindValues: ['staff', 'liaison', 'other'],
    identityActionConfirmVisible: false,
    identityActionConfirmTitle: '',
    identityActionConfirmText: '',
    identityActionConfirmAction: null,
    assignmentDepartmentIndex: 0,
    assignmentIdentityIndex: 0,
    assignmentWorkGroupIndex: 0,
    assignmentWorkGroupOptions: [],
    reactivatingHrId: '',
    profileRejectVisible: false,
    profileRejectStudentId: '',
    profileRejectReason: '',
    personCorrectionVisible: false,
    personCorrectionPreview: null,
    personCorrectionConfirmed: false,
    personCorrectionProfileValues: {},
    showAddEditForm: false,
    showTemplateConfig: false,
    hrForm: emptyHrForm(),
    hrList: [],
    adminForm: emptyAdminForm(),
    adminFormVisible: false,
    adminDeleteConfirmVisible: false,
    adminDeleteConfirmId: '',
    adminDeleteConfirmName: '',
    adminLevelIndex: 0,
    adminList: [],
    csvName: '',
    showCsvMappingDialog: false,
    csvImportRows: [],
    csvImportHeaders: [],
    csvImportDataRows: [],
    csvImportSheetName: '',
    csvImportSourceType: '',
    csvImportFileName: '',
    csvImportSamples: [],
    csvImportLoading: false,
    csvImportSkipInvalid: false,
    showHrImportPreview: false,
    hrImportPreview: {
      fileName: '',
      sheetName: '',
      totalRows: 0,
      validRows: 0,
      invalidRows: 0,
      newRecords: 0,
      updateRecords: 0,
      preservedEmptyFields: 0,
      mappings: [],
      ignoredColumns: [],
      newDepartments: [],
      newIdentities: [],
      newWorkGroups: [],
      canImport: false,
      skipInvalid: false
    },
    showValidationErrors: false,
    validationErrors: [],
    validationErrorCards: [],
    validationErrorSummary: '',
    departmentForm: emptyDepartmentForm(),
    departmentList: [],
    workGroupForm: emptyWorkGroupForm(),
    workGroupList: [],
    identityForm: emptyIdentityForm(),
    identityList: [],
    departmentOptions: [],
    identityOptions: [],
    workGroupOptions: [],
    timezoneOptions: utils.TIMEZONE_OPTIONS,
    timezoneIndex: 20,
    systemConfig: { timezone: 8 },
    // ─── Publication management ───
    publicationsLoading: false,
    pubBatchRunning: false,
    publicationList: [],
    publicationForm: { id: '', activityId: '', activityName: '', isPublished: false },
    publicationAccess: {},
    publicationActivityOptions: [],
    publicationCanCreate: false,
    publicationExportOnly: false,
    publicationCandidatesLoadFailed: false,
    expandedPublicationRuleId: '',

    // View rule category form (mirrors ruleForm pattern)
    pubViewRuleForm: { id: '', publicationId: '', granteeDepartmentId: '', granteeDepartment: '', granteeIdentityId: '', granteeIdentity: '', isClauseEditorVisible: false, clauseEditingIndex: -1, clauseScopeType: 'own_results', clauseScopeLabel: localeCopy.copy_9a4a6e8793, clauseTargetIdentityId: '', clauseTargetIdentity: '', clauseDisplayMode: 'score', clauseGradeBands: [], clauses: [] },
    pubViewRuleList: [], pubViewRuleListView: [],
    pubViewRuleFilters: { department: localeCopy.copy_31d4595959, identity: localeCopy.copy_31d4595959 },
    pubViewRuleFilterOptions: { departments: [localeCopy.copy_31d4595959], identities: [localeCopy.copy_31d4595959] },
    pubViewRuleSelectedIds: {},
    pubViewRuleAllSelected: false,

    // Merit rule category form (mirrors ruleForm pattern + quota fields)
    pubMeritRuleForm: { id: '', publicationId: '', granteeDepartmentId: '', granteeDepartment: '', granteeIdentityId: '', granteeIdentity: '', isClauseEditorVisible: false, clauseEditingIndex: -1, clauseScopeType: 'all_people', clauseScopeLabel: localeCopy.copy_9a2854d17d, clauseTargetIdentityId: '', clauseTargetIdentity: '', clauseQuotaLimit: 0, clauseRequireExactQuota: false, clauses: [] },
    pubMeritRuleList: [], pubMeritRuleListView: [],
    pubMeritRuleFilters: { department: localeCopy.copy_31d4595959, identity: localeCopy.copy_31d4595959 },
    pubMeritRuleFilterOptions: { departments: [localeCopy.copy_31d4595959], identities: [localeCopy.copy_31d4595959] },
    pubMeritRuleSelectedIds: {},
    pubMeritRuleAllSelected: false,

    // Designation picker (now uses clauseId)
    designationList: [],
    publicationAssignmentCandidates: [],
    showDesignationPicker: false,
    designationPickerClauseId: '',
    designationPickerPubId: '',
    designationPickerQuota: '',
    designationPickerHrList: [],
    designationPickerFilteredList: [],
    designationPickerSelectedIds: [],
    designationPickerSelectedList: [],
    desigFilterDept: localeCopy.copy_31d4595959, desigFilterIdent: localeCopy.copy_31d4595959,
    desigFilterDeptOptions: [localeCopy.copy_31d4595959], desigFilterIdentOptions: [localeCopy.copy_31d4595959],
    desigSearchKeyword: '',
    viewScopeOptions: utils.VIEW_SCOPE_OPTIONS,
    viewScopeLabelMap: utils.VIEW_SCOPE_LABEL_MAP,
    displayModeOptions: [
      { value: 'score', label: localeCopy.copy_9f601dac32 },
      { value: 'grade', label: localeCopy.copy_24fb296f09 }
    ],
    // Grade band expand/collapse (Feature 4)
    expandedGradeBandIndex: -1,
    gradeBandColorMap: { [localeCopy.copy_56cbab8f45]: '#f59e0b', [localeCopy.copy_4f5ffea945]: '#10b981', [localeCopy.copy_6de197a041]: '#3b82f6', [localeCopy.copy_c5b6490a3f]: '#ef4444' },

    // Merit list summary (Feature 5)
    meritSummaryGroups: [],
    meritSummaryFilteredGroups: [],
    meritSummaryFilterDept: localeCopy.copy_31d4595959,
    meritSummaryFilterIdent: localeCopy.copy_31d4595959,
    meritSummaryFilterWg: localeCopy.copy_31d4595959,
    meritSummaryDeptOptions: [localeCopy.copy_31d4595959],
    meritSummaryIdentOptions: [localeCopy.copy_31d4595959],
    meritSummaryWgOptions: [{label: localeCopy.copy_31d4595959, departmentName: ''}],
    meritSummaryWgIndex: 0,
    meritSummaryLoading: false,
    meritSummaryLoaded: false,
    meritSummaryLoadFailed: false,
    expandedMeritSummaryClauseId: ''
  },

  methods: {
  applyNavigationBarMetrics() {
    this.setData({ navTopPx: getNavigationBarMetrics().totalHeight });
  },

  workbenchLoad(options) {
    this.applyNavigationBarMetrics();
    this._subApp = (options && options.subApp) || 'scoring';
    this._requestedTab = (options && options.tab) || '';
    this._requestedHrId = options && /^[A-Za-z0-9_-]{1,64}$/.test(options.hrId || '') ? options.hrId : '';
    this._copiedConfiguration = options && /^[A-Za-z0-9_-]{1,64}$/.test(options.copyId || '')
      ? { kind: options.copyKind, id: options.copyId } : null;
    if (this._copiedConfiguration && this._copiedConfiguration.kind === 'hr.directoryRules') {
      this.setData({ hrInfoMode: 'directory', directoryCopyId: this._copiedConfiguration.id });
    }
    this.applySubAppFilter();
  },

  workbenchShow() {
    this._pageVisible = true;
    this.setData({ permissionNotice: '', permissionChecked: this.data.hasPermission });
    this.bindDialogKeyboard();
    const consumed = orgSession.consume(this);
    const organizationChanged = consumed.changed;
    if (organizationChanged) {
      orgSession.invalidateRequests(this);
      this._activitySave = null;
      this._stampFileOwner = null;
      this._verifyFileOwner = null;
      this._stampImageData = '';
      this._verificationFileBase64 = '';
      this._bootstrapKey = '';
      this._bootstrapComplete = false;
      this._bootstrapPromise = null;
      this._hrProfileRawRows = [];
      this._hrProfileFilteredRows = [];
      this._hrList = [];
      this.setData({
        authBatchOutcome: null, authActionLoadingKey: '',
        hasPermission: false, objectivePending: false,
        activityList: [], activityListNotice: '',
        currentActivityTargetKind:'person',currentActivityObjects:[],currentActivityId: '',
        currentActivityName: '',
        activityVisibilityDictionaries:{},activityVisibilityLoading:false,activityVisibilityFailed:false,activityForm: emptyActivityForm(),activityVisibilityValue:[],activityCandidates:[],activityVisiblePeople:[],activitySourcePicker:false,activitySourceObjects:[],activitySourceTypes:[],activitySourceValue:[],activitySourceLoading:false,
        templateList: [],
        ruleTemplateList: [],
        templateForm: emptyTemplateForm(),
        ruleList: [],
        ruleListView: [],
        objectiveEditing: false, objectiveCategories: [], objectiveByRule: {}, objectiveReady: false, rulesLoadedFor: '',
        selectedRuleIds: [],
        selectedRuleIdMap: {},
        ruleFilters: emptyRuleFilters(),
        ruleForm: emptyRuleForm(true),rulePickingTarget:false,ruleWorkGroups:[],ruleTargetPeople:[],ruleScorerRows:[],ruleTargetRows:[],ruleTargetSummaries:[],ruleScorerPicker:false,ruleObjectPicker:false,ruleScorerValue:[],ruleObjectValue:[],ruleAssignments:[],ruleObjects:[],ruleScorerOptions:[],ruleScorerPeople:[],ruleObjectOptions:[],ruleObjectNames:[],ruleGroupSummary:'',
        publicationList: [],
        publicationForm: { id: '', activityId: '', activityName: '', isPublished: false },
        publicationAccess: {},
        publicationActivityOptions: [],
        publicationCanCreate: false,
        publicationExportOnly: false,
        publicationCandidatesLoadFailed: false,
        expandedPublicationRuleId: '',
        pubViewRuleList: [],
        pubViewRuleListView: [],
        pubMeritRuleList: [],
        pubMeritRuleListView: [],
        designationList: [],
        publicationAssignmentCandidates: [],
        pubViewRuleFilters: { department: localeCopy.copy_31d4595959, identity: localeCopy.copy_31d4595959 },
        pubMeritRuleFilters: { department: localeCopy.copy_31d4595959, identity: localeCopy.copy_31d4595959 },
        desigSearchKeyword: '',
        meritSummaryGroups: [],
        meritSummaryFilteredGroups: [],
        meritSummaryLoading: false,
        meritSummaryLoaded: false,
        meritSummaryLoadFailed: false,
        hrList: [],
        reactivatingHrId: '',
        hrProfileRows: [],
        hrDirectoryBoard: null,
        hrInsights: null,
        hrInsightAvailable: false,
        hrDirectoryComplete: false,
        hrDirectoryHasMembers: false,
        hrDirectoryRetry: false,
        hrProfileResultCount: 0,
        hrProfileResultSummary: '',
        hrProfileVisibleCount: 0,
        hrProfileHasMore: false,
        hrProfileFields: [],
        hrProfileTemplateList: [],
        activeHrProfileSnapshot: null,
        showHrTemplateEditor: false,
        hrTemplateSwitchVisible: false,
        hrTemplateSwitchTarget: null,
        hrTemplateSwitchSources: [],
        hrTemplateSwitchToken: '',
        hrTemplateSwitchSummary: null,
        hrTemplateSwitchBlockVisible: false,
        hrTemplateSwitchBlockReport: null,
        crossOrgMigrationVisible: false,
        crossOrgMigrationMembers: [],
        crossOrgMigrationSelectedMembers: [],
        crossOrgMigrationToken: '',
        crossOrgMigrationFieldPlan: [],
        crossOrgMigrationReport: [],
        crossOrgMigrationConflicts: [],
        hrProfileFilters: emptyHrProfileFilters(),
        hrProfileFilterOptions: emptyHrProfileFilterOptions(),
        hrProfileActiveFilterChips: [],
        hrProfileSearchFieldIndex: 0,
        hrProfileSortIndex: 0,
        departmentList: [],
        workGroupList: [],
        identityList: [],
        departmentOptions: [],
        workGroupOptions: [],
        identityOptions: [],
        adminList: [],
        dictionaryLoadState: {
          departments: { status: 'idle', message: '' },
          identities: { status: 'idle', message: '' },
          workGroups: { status: 'idle', message: '' }
        },
        dictionaryUsageDialog: {
          visible: false,
          targetName: '',
          usages: []
        },
        resultFilters: emptyResultFilters(),
        resultSearchText: '',
        resultPage: 1,
        recordDetailPopupVisible: false,
        scorerTargetPopupVisible: false,
        showAddEditForm: false,
        showHrPersonDetail: false,
        profileRejectVisible: false,
        profileRejectStudentId: '',
        profileRejectReason: '',
        hrPermanentDeletionVisible: false,
        hrPermanentDeletionTarget: null,
        hrPermanentDeletionPreview: null,
        hrPermanentDeletionResult: null,
        hrPermanentDeletionLoading: false,
        personCorrectionVisible: false,
        personCorrectionPreview: null,
        personCorrectionConfirmed: false,
        personCorrectionProfileValues: {},
        showCsvMappingDialog: false,
        showHrImportPreview: false,
        csvHeaders: [],
        csvRows: [],
        csvColumnMappings: [],
        hrImportPreview: null,
        organizationList: [],
        orgFormVisible: false,
        auditTemplateStepEditorVisible: false,
        auditStepConditionEditorVisible: false,
        auditStarterConditionEditorVisible: false,
        auditMultiPickerVisible: false, auditMultiPickerItems: [], auditMultiPickerValue: [], auditMultiPickerFilters: [], auditMultiPickerDeptTabs: [],
        auditAssignmentPickerVisible: false, auditAssignmentPickerOptions: [], auditAssignmentPickerValue: [], auditAssignmentPickerHint: '',
        ...emptyAuditDirectories(),
        stampForm: { id: '', name: '', imageData: '' }, stampFormError: '', stampImagePreview: '', stampImageReading: false,
        verificationFilePath: '', verificationFileName: '', verificationFileReading: false, verificationFileSize: 0,
        verificationInputNumber: '', verificationResult: null,
        verificationPermissions: [],
        loadingMap: {}, deletingAuditSubmission: ''
      });
      this.clearScoreResultsState();
    }
    // 组织名称必须与本轮统一会话一致，兼容 storage 可能仍在异步落盘。
    const activeOrgId = consumed.snapshot.orgId || '';
    const activeOrgName = consumed.snapshot.orgName || '';
    if (activeOrgId !== this.data.currentOrganizationId
      || (activeOrgName && activeOrgName !== this.data.currentOrganizationName)) {
      this.setData({
        currentOrganizationId: activeOrgId,
        currentOrganizationName: activeOrgName
      });
    }
    // 监听组织切换事件（匹配 portal 页模式）
    if (!this._boundOnOrgChanged) {
      this._boundOnOrgChanged = this._onOrgChanged.bind(this);
      eventBus.on('org:changed', this._boundOnOrgChanged);
    }
    this.startPermissionCheckGuard();
    const pages = this.data.embeddedWorkbench && typeof getCurrentPages === 'function' ? getCurrentPages() : [];
    const host = pages[pages.length - 1];
    const initialAccess = host && host.takeManagementAccess && host.takeManagementAccess(this._subApp);
    const tabRun = this._tabRun;
    return this.bootstrapPage(initialAccess).then(async () => {
      if (this._subApp !== 'scoring' || !this._pageVisible || !this.data.hasPermission
        || tabRun !== this._tabRun || !orgSession.isCurrent(consumed.snapshot)) return;
      // 隐藏期间只保留原身份的本次写入回执，重新授权后继续处理，不重发。
      if (this._activitySave) await this.resumeActivitySave();
    });
  },

  // 人事成员目录随页面自然铺开，页面滚到底时继续渲染下一批成员。
  workbenchReachBottom() {
    if (this.data.activeTab === 'rules') {
      const panel = this.selectComponent('#objective-panel');
      if (panel) panel.loadMoreScores();
      return;
    }
    if (this.data.activeTab !== 'hrInfo' || this.data.hrInfoMode !== 'profiles') return;
    if (!this.data.hrProfileHasMore) return;
    this.loadMoreHrProfileRows();
  },

  workbenchHide() {
    this._correctionTarget = null;
    this._tabRun = (this._tabRun || 0) + 1;
    this._identityPendingPayload = null;
    this._pageVisible = false;
    this._pageVisibilityGeneration = (this._pageVisibilityGeneration || 0) + 1;
    this._authorizationReadGeneration = (this._authorizationReadGeneration || 0) + 1;
    this._bootstrapKey = '';
    this._bootstrapComplete = false;
    orgSession.invalidateRequests(this);
    this._auditPersonnelSource = [];
    this._hrList = [];
    // 微信文件选择器会短暂隐藏宿主。恢复权限校验时只保留内联表单，不展示旧目录。
    const hiddenState = { user: null, hasPermission: false, actionCapabilities: {}, isSuperAdmin: false,
      ...(this.data.activeTab === 'hrInfo' ? { hrInsights: null, hrInsightAvailable: false } : {}),
      objectivePending: this.data.activeTab === 'rules' && this.data.hasPermission,
      ...(this.data.scoringWorkspace ? {
        ...(this._activityPicker ? this.activityPickerReset() : {}),
        ...(this.data.activityVisibilityLoading ? { activityVisibilityLoading: false, activityVisibilityFailed: true } : {}),
        activitySourceLoading: false, 'loadingMap.activities': false, 'loadingMap.rules': false,
        'loadingMap.departments': false, 'loadingMap.identities': false, 'loadingMap.workGroups': false,
        'loadingMap.templates': false, 'loadingMap.results': false, 'loadingMap.publications': false,
        'loadingMap.export_overview': false, 'loadingMap.export_detail': false, 'loadingMap.export_completion': false
      } : {}),
      identityPreview: null, identityVisibleList: [], identityNatureOptions: [], identityActionNotice: '',
      authBatchOutcome: null, authActionLoadingKey: '',
      savingDetailHr: false, personCorrectionVisible: false, personCorrectionPreview: null,
      personCorrectionConfirmed: false, personCorrectionProfileValues: {},
      ...(this._subApp === 'audit' ? {
        ...emptyAuditDirectories(),
        'loadingMap.auditTemplateDirectory': false, 'loadingMap.auditTemplates': false,
        'loadingMap.auditSubmissions': false, 'loadingMap.auditProgress': false, 'loadingMap.auditStamps': false
      } : {}),
      auditPersonnelPickerVisible: false, auditPersonnelPickerOptions: [], auditPersonnelPickerValue: [],
      auditMultiPickerVisible: false, auditMultiPickerItems: [], auditMultiPickerValue: [], auditMultiPickerFilters: [], auditMultiPickerDeptTabs: [],
      auditAssignmentPickerVisible: false, auditAssignmentPickerOptions: [], auditAssignmentPickerValue: [], auditAssignmentPickerHint: '',
      verificationPermissions: [], verificationGrantHrId: '', verificationGrantHrName: '', verificationResult: null,
      'loadingMap.verifyChain': false,
      managedDepartmentList: [], managedIdentityList: [], managedWorkGroupList: [] };
    // 打开系统文件预览也会暂离。保留活动和筛选，返回并重新授权后再读结果与明细。
    if (this.data.scoringWorkspace) {
      this.clearScoreResultsState(hiddenState, { keepFilters: true });
    } else {
      this.setData(hiddenState);
    }
    this.unbindDialogKeyboard();
    this.clearPermissionCheckGuard();
    if (this.cancelHrTemplateSaveContinuation) this.cancelHrTemplateSaveContinuation();
    // 页面隐藏时移除监听，避免重复注册
    if (this._boundOnOrgChanged) {
      eventBus.off('org:changed', this._boundOnOrgChanged);
      this._boundOnOrgChanged = null;
    }
  },

  workbenchUnload() {
    this._pageVisible = false;
    this._activitySave = null;
    this._stampFileOwner = null;
    this._verifyFileOwner = null;
    this._stampImageData = '';
    this._verificationFileBase64 = '';
    this.unbindDialogKeyboard();
    this.releaseDialogScrollLock();
    this.clearPermissionCheckGuard();
    if (this.cancelHrTemplateSaveContinuation) this.cancelHrTemplateSaveContinuation();
    orgSession.invalidateRequests(this);
    if (this._boundOnOrgChanged) {
      eventBus.off('org:changed', this._boundOnOrgChanged);
      this._boundOnOrgChanged = null;
    }
  },

  _onOrgChanged(event) {
    if (!this._pageVisible || !event || ['user', 'admin'].indexOf(event.role) < 0) return;
    this.workbenchShow();
  },

  onSystemTimezoneChanged() {
    if (!this._pageVisible) return Promise.resolve();
    if (!this._bootstrapComplete) return Promise.resolve(this.bootstrapPage());
    return this._refreshActiveOrganizationTab(this.data.activeTab);
  },

  async _refreshActiveOrganizationTab(tab) {
    if (needsScoringDirectory(tab, this.data.authorizationEnforced)) {
      return loadScoringTab(this, tab);
    }
    const loaders = {
      hrInfo: () => {
        const loads = [];
        if (this.data.canBrowseHrInfo) loads.push(this.loadHrList(), this.loadHrProfileAdminData());
        else if (this.data.canReadAuthGovernance) loads.push(this.loadHrGovernanceDirectory());
        return Promise.all(loads);
      },
      hrTemplates: () => this.loadHrProfileTemplates(),
      departments: () => this.loadDepartmentList(),
      workGroups: () => this.loadWorkGroupList(),
      identities: () => this.loadIdentityList(),
      admins: () => this.loadAdminList(),
      settings: () => Promise.all([this.loadSystemConfig(), this.loadOrganizations()]),
      publications: () => this.loadPublicationActivityOptions()
    };
    if (loaders[tab]) return Promise.resolve(loaders[tab]());
    return Promise.resolve();
  },

  onOrgTap() {
    const hasUnsavedWork = !!(
      this.data.showAddEditForm || this.data.showCsvMappingDialog || this.data.showHrImportPreview ||
      this.data.orgFormVisible || this.data.auditTemplateStepEditorVisible ||
      this.data.auditStepConditionEditorVisible || this.data.auditStarterConditionEditorVisible ||
      (this.data.ruleForm && (this.data.ruleForm.isRuleClauseEditorVisible || this.data.ruleForm.isTemplateConfigEditorVisible))
    );
    if (hasUnsavedWork) {
      this.setData({ contextSwitchGuardVisible: true });
      return;
    }
    navigateToTrustedRoute('/subpackages/org/pages/identitySwitch/identitySwitch');
  },

  closeContextSwitchGuard() {
    this.setData({ contextSwitchGuardVisible: false });
  },

  showCsvSampleValue(e) {
    const value = e && e.currentTarget && e.currentTarget.dataset
      ? String(e.currentTarget.dataset.value || '')
      : '';
    if (!value) return;
    appToast.showModal({
      title: localeCopy.copy_651186ec82,
      content: value,
      showCancel: false,
      confirmText: localeCopy.copy_b722908172
    });
  },

  onObjectiveCategories(event) {
    const { activityId, groups, ready, assignments } = event.detail;
    if (activityId !== this.data.currentActivityId || this.data.activeTab !== 'rules') return;
    // 面板挂载时会先通知空目录，父页切换页签已清空时不能在本次更新里再写一次。
    if (!ready && !this.data.objectiveReady && !groups.length && !(this.data.objectiveCategories || []).length &&
        !Object.keys(assignments || {}).length && !Object.keys(this.data.objectiveByRule || {}).length) return;
    this.setData({ objectiveCategories: groups, objectiveByRule: assignments || {}, objectiveReady: Boolean(ready) });
  },

  async objectiveRuleAction(event) {
    if (this.data.objectiveBusy || this.data.loadingMap.saveRule || this.data.loadingMap.batchSaveRules) return;
    const action = event.currentTarget.dataset.action;
    const panel = this.selectComponent('#objective-panel');
    if (action === 'subject' && !this.data.objectiveEditing) return this.editRule(event);
    if (!panel || !this.data.objectiveReady) return appToast.showModal({
      title: this.data.objectiveCopy.title, content: this.data.objectiveCopy.unavailable, showCancel: false
    });
    if (!await panel.leaveEditor()) return;
    if (action === 'subject') return this.editRule(event);
    if (action === 'add' || action === 'edit') return panel.openEditor(event);
    if (action === 'scores') return panel.openScores(event);
    if (action === 'remove') return panel.remove(event);
  },

  onObjectiveEntryError(event) {
    const { index, session } = event.detail;
    const panel = this.selectComponent('#objective-panel');
    if (!panel) return;
    const { revealScoringEditor } = require('./modules/editorNavigation');
    revealScoringEditor(this, '#objective-answer-' + index, '#objective-panel', () =>
      this.selectComponent('#objective-panel') === panel && panel.data.manual &&
      panel.data.manual.entrySession === session && panel.data.manual.invalidIndex === index);
  },

  onObjectiveEntryReturn(event) {
    const { index, id } = event.detail;
    const panel = this.selectComponent('#objective-panel');
    if (!panel || !Number.isInteger(index) || index < 0) return;
    const { selectedItem, search } = panel.data;
    const current = () => {
      const { activity, combined, manual, preview, scoreRows } = panel.data;
      return this._pageVisible !== false && this.data.hasPermission && this.data.activeTab === 'rules' &&
        this.data.objectiveEditing && this.selectComponent('#objective-panel') === panel &&
        selectedItem && panel.data.selectedItem === selectedItem && selectedItem.canImport && !selectedItem.locked &&
        activity && !activity.locked && activity.id === selectedItem.activityId &&
        (!combined || activity.id === this.data.currentActivityId) && !manual && !preview &&
        panel.data.search === search && scoreRows[index] && scoreRows[index].id === id;
    };
    if (!current()) return;
    const { revealScoringEditor } = require('./modules/editorNavigation');
    revealScoringEditor(this, '#objective-score-row-' + index, '#objective-panel', (rect, inset) => {
      if (!current()) return false;
      const height = wx.getWindowInfo && (wx.getWindowInfo() || {}).windowHeight;
      return !(rect.top >= inset && rect.bottom <= height);
    });
  },

  onObjectiveStateChange(event) {
    const { busy, visible, editing } = event.detail;
    if (this.data.objectiveBusy === Boolean(busy) && this.data.objectivePickerVisible === Boolean(visible) &&
        this.data.objectiveEditing === Boolean(editing)) return;
    this.setData({ objectiveBusy: Boolean(busy), objectivePickerVisible: Boolean(visible), objectiveEditing: Boolean(editing) });
    if (this.data.embeddedWorkbench) this.triggerEvent('objectivechange', { busy, visible });
  },

  onObjectiveScoresChanged() {
    this.invalidateScoreResultsCache();
    if (this.data.embeddedWorkbench) this.triggerEvent('ruleschanged');
  },

  onPersonalDirectoryChange(event) {
    if (event.detail.available || !this._pageVisible || !this.data.hasPermission ||
        this.data.activeTab !== 'rules' || this.data.subjectiveAvailable) return;
    const tabs = this._visibleTabs.filter(tab => tab !== 'rules');
    this._visibleTabs = tabs;
    const activeTab = tabs[0] || '';
    this.setData({ visibleTabs: tabs, activeTab, hasPermission: tabs.length > 0,
      objectiveBusy: false, objectiveEditing: false, objectivePickerVisible: false });
    if (activeTab === 'results' || activeTab === 'publications') this._refreshActiveOrganizationTab(activeTab);
  },

  applySubAppFilter(profileOverride, personalAvailable = false) {
    const subApp = this._subApp || 'scoring';
    const SUB_APP_ADMIN_TABS = {
      scoring: ['activities', 'templates', 'rules', 'results', 'publications'],
      hr: ['hrInfo', 'hrTemplates', 'departments', 'workGroups', 'assignmentNatures', 'identities'],
      system: ['admins', 'settings'],
      audit: ['auditTemplates', 'auditStamps', 'auditSubmissions', 'auditVerification']
    };
    const profile = profileOverride || adminPermissions.getAdminProfile();
    this._visibleTabs = adminPermissions.filterTabs(SUB_APP_ADMIN_TABS[subApp] || SUB_APP_ADMIN_TABS.scoring, profile);
    const subjectiveAvailable = this._visibleTabs.includes('rules');
    if (subApp === 'scoring' && !this.data.embeddedWorkbench && !subjectiveAvailable && personalAvailable) {
      // 内嵌工作台由业务首页提供录入入口，独立管理页只为实际分配的任务补充入口。
      const trailing = this._visibleTabs.findIndex(tab => tab === 'results' || tab === 'publications');
      this._visibleTabs.splice(trailing < 0 ? this._visibleTabs.length : trailing, 0, 'rules');
    }
    const requestedTab = this._requestedTab;
    const requestedVisible = requestedTab && this._visibleTabs.indexOf(requestedTab) >= 0;
    const SUB_APP_LABELS = { scoring: localeCopy.copy_33a502217d, hr: localeCopy.copy_eb65126cfe, system: localeCopy.copy_5b4cf5d1bf, audit: localeCopy.copy_4f6ab0ccf7 };
    this._subAppLabel = SUB_APP_LABELS[subApp] || '';
    this.setData({
      navigationTitle: localeCopy.pageTitle(this._subAppLabel || localeCopy.copy_33a502217d),
      visibleTabs: this._visibleTabs,
      subAppLabel: this._subAppLabel,
      scoringWorkspace: subApp === 'scoring',
      hrWorkspace: subApp === 'hr',
      subjectiveAvailable,
      activeTab: requestedVisible
        ? requestedTab
        : (this._visibleTabs.indexOf(this.data.activeTab) >= 0 ? this.data.activeTab : (this._visibleTabs[0] || ''))
    });
    if (requestedVisible) this._requestedTab = '';
  },

  // 判定只关心“还是不是同一个工作角色和组织”。存储落盘先后会让版本号变化，
  // 但身份没变时不能因此中止加载，否则真机会卡在判定之前。
  sessionIdentityChanged(snapshot) {
    const current = orgSession.getSnapshot();
    return !snapshot || !current
      || snapshot.orgId !== current.orgId
      || snapshot.role !== current.role
      || snapshot.contextId !== current.contextId
      || snapshot.token !== current.token;
  },

  // 真机上请求偶发一直 pending（服务端已返回 200，客户端仍未回调）。判定不能
  // 无限停在加载中：超时后按当前结果收尾，用户再次进入会重新判定并自愈。
  startPermissionCheckGuard() {
    this.clearPermissionCheckGuard();
    this._permissionCheckGuard = setTimeout(() => {
      this._permissionCheckGuard = null;
      if (this.data.permissionChecked) return;
      this.setData({ permissionChecked: true });
    }, 6000);
  },

  clearPermissionCheckGuard() {
    if (this._permissionCheckGuard) {
      clearTimeout(this._permissionCheckGuard);
      this._permissionCheckGuard = null;
    }
  },

  // 鸿蒙等真机上，工作角色目录与权限目录可能因为存储桥或网络时序晚一步落地。
  // 页面在判定“无权限”之前补取一次，并且只补取一次，避免异常状态下反复请求。
  async retryAdminProfile(fallbackProfile) {
    if (this._adminProfileRetryUsed) {
      return authContext.getRuntimeProfile('admin') || fallbackProfile || null;
    }
    this._adminProfileRetryUsed = true;
    try {
      await authContext.refreshCatalog();
    } catch (error) {
    }
    const restored = authContext.getRuntimeProfile('admin');
    if (restored && (restored.adminLevel || (restored.permissionKeys || []).length)) return restored;
    // 当前会话不是管理员时不必再取权限目录，直接按补取结果返回。
    if (orgSession.getSnapshot().role !== 'admin') return restored || fallbackProfile || null;
    try {
      return await adminPermissions.refreshMyPermissions() || restored || fallbackProfile || null;
    } catch (error) {
      return restored || fallbackProfile || null;
    }
  },

  async bootstrapPage(initialAccess) {
    const authorizationGeneration = (this._authorizationReadGeneration || 0) + 1;
    this._authorizationReadGeneration = authorizationGeneration;
    let adminProfile = authContext.getRuntimeProfile('admin');
    let activeSession = orgSession.getSnapshot();
    let activeRole = activeSession.role || '';
    let access;
    try {
      access = initialAccess || await readCurrentAuthorizationAccess();
    } catch (error) {
      if (!this._pageVisible || authorizationGeneration !== this._authorizationReadGeneration || this.sessionIdentityChanged(activeSession)) return;
      this.clearPermissionCheckGuard();
      this._bootstrapKey = '';
      this._visibleTabs = [];
      this.setData({ user: null, hasPermission: false, visibleTabs: [], permissionChecked: true, isSuperAdmin: false,
        ...(this._subApp === 'audit' ? emptyAuditDirectories() : {}),
        canReadOrganizations: false, canRenameOwnOrganization: false, organizationList: [], orgFormVisible: false,
        canManageAdmins: false, canReadAdmins: false, canWriteAdmins: false, permissionNotice: authorizationCopy.operationFailed });
      return;
    }
    if (!access || !this._pageVisible || authorizationGeneration !== this._authorizationReadGeneration || this.sessionIdentityChanged(activeSession)) return;
    if (access.mode === 'enforced') {
      const currentProfile = authContext.getRuntimeProfile(activeRole);
      adminProfile = Object.assign({}, currentProfile || {}, { authorizationAccess: access,
        permissions: {}, permissionKeys: [], adminLevel: activeRole === 'admin' && currentProfile ? currentProfile.adminLevel : '' });
    } else {
    if (activeRole === 'admin') {
      try {
        // 管理子应用每次新建页面都按服务端当前会话重建角色资料。不能相信
        // 其他分包留下的 profile，即使它非空，也可能仍属于切换前的组织。
        await authContext.refreshCatalog();
      } catch (error) {
      }
      if (this.sessionIdentityChanged(activeSession)) {
        // 刷新期间工作角色或组织确实被切换：用最新会话重跑一次；仍不稳定时按
        // 最新会话继续判定，不能把页面停在加载中。
        if (!this._bootstrapContextRetried) {
          this._bootstrapContextRetried = true;
          return this.bootstrapPage();
        }
      } else {
        this._bootstrapContextRetried = false;
      }
      activeSession = orgSession.getSnapshot();
      activeRole = activeSession.role || '';
      adminProfile = authContext.getRuntimeProfile('admin');
    }

    if (!adminProfile || activeRole !== 'admin') {
      // 真机上存储桥与网络时序可能让目录资料晚一步落地；先补取一次，再判定
      // 是否真的没有管理权限，避免把管理员误判成“无权限”。
      adminProfile = await this.retryAdminProfile(adminProfile);
      activeSession = orgSession.getSnapshot();
      activeRole = activeSession.role || '';
      if (!adminProfile || activeRole !== 'admin') {
        this._bootstrapKey = '';
        this._visibleTabs = [];
        this.clearPermissionCheckGuard();
        this.setData({
          user: null,
          hasPermission: false,
          visibleTabs: [],
          permissionChecked: true,
          isSuperAdmin: false,
          canManageAdmins: false,
          canReadAdmins: false,
          canWriteAdmins: false
        });
        return;
      }
    }

    try {
      adminProfile = await adminPermissions.refreshMyPermissions() || adminProfile;
    } catch (error) {
      adminProfile = await this.retryAdminProfile(adminProfile) || adminProfile;
    }
    if (this.sessionIdentityChanged(activeSession)) {
      if (!this._bootstrapContextRetried) {
        this._bootstrapContextRetried = true;
        return this.bootstrapPage();
      }
    } else {
      this._bootstrapContextRetried = false;
    }
    activeSession = orgSession.getSnapshot();
    adminProfile = authContext.getRuntimeProfile('admin') || adminProfile;
    // 权限目录没有落地时资料里既没有管理级别也没有权限键，此时再补取一次，
    // 仍拿不到才按无权限处理。
    if (!adminProfile.adminLevel && !(adminProfile.permissionKeys || []).length) {
      adminProfile = await this.retryAdminProfile(adminProfile) || adminProfile;
    }
    }
    if (!this._pageVisible || authorizationGeneration !== this._authorizationReadGeneration || this.sessionIdentityChanged(activeSession)) return;
    const isSuperAdmin = !!adminProfile && activeRole === 'admin' && adminProfile.adminLevel === 'super_admin';
    const actionCapabilities = {};
    (access.grantedCapabilities || []).forEach(capability => { actionCapabilities[capability] = true; });
    let personalAvailable = false;
    let permissionNotice = '';
    if (this._subApp === 'scoring' && !this.data.embeddedWorkbench &&
        !adminPermissions.filterTabs(['rules'], adminProfile).length) {
      try {
        const response = await callFunction({ name: 'listObjectiveScoreItems', data: {} });
        personalAvailable = readPersonalDirectory(response).items.length > 0;
      } catch (error) {
        if (!(error && (error.statusCode === 403 || (error.data && error.data.status === 'forbidden')))) {
          permissionNotice = this.data.objectiveCopy.loadFailed;
        }
      }
      if (!this._pageVisible || authorizationGeneration !== this._authorizationReadGeneration || this.sessionIdentityChanged(activeSession)) return;
    }
    this.applySubAppFilter(adminProfile, personalAvailable);

    const allowed = (legacy, actions) => access.mode === 'enforced'
      ? actions.some(action => actionCapabilities[action] === true) : adminPermissions.hasAny(adminProfile, legacy);
    const canReadAdmins = allowed(['system.admin_accounts.read', 'system.admin_accounts.write'], ['system.adminAccounts.read']);
    const canWriteAdmins = allowed(['system.admin_accounts.write'], ['system.adminAccounts.create', 'system.adminAccounts.update', 'system.adminAccounts.delete']);
    const canBrowseHrInfo = allowed(['hr.people', 'hr.people.delete', 'hr.profile_review'], ['hr.people.read', 'hr.profileReview.read']);
    const canManageDirectory = allowed(['hr.directory.manage'], ['hr.directoryRules.read', 'hr.directoryRules.create', 'hr.directoryRules.update', 'hr.directoryRules.delete']);
    const canReadAuthGovernance = allowed(['auth.identity.verify', 'auth.accounts.recover', 'auth.accounts.global_manage'], [
      'auth.identity.read', 'auth.identity.verify', 'auth.recovery.read', 'auth.recovery.update',
      'auth.accounts.read', 'auth.accounts.update', 'auth.accounts.freeze', 'auth.accounts.unbindWechat',
      'auth.accounts.resetPassphrase', 'auth.accounts.revokePassphrase', 'auth.accounts.revokeSession',
      'auth.accounts.manageRecoveryCode', 'auth.accounts.approveRecovery'
    ]);
    const canUseHrProfiles = canReadAuthGovernance || allowed(['hr.people', 'hr.people.delete', 'hr.import', 'hr.profile_review'],
      ['hr.people.read', 'hr.people.create', 'hr.people.update', 'hr.people.delete', 'hr.import.read', 'hr.import.create', 'hr.profileReview.read',
        'hr.profileMigration.read', 'hr.profileMigration.request', 'hr.profileMigration.approve', 'hr.profileMigration.execute']);
    const canManageAuthPolicy = allowed(['auth.policy.manage'], ['auth.policy.read', 'auth.policy.update']);
    const hrInfoModes = [];
    if (canUseHrProfiles) hrInfoModes.push('profiles');
    if (canManageDirectory) hrInfoModes.push('directory');
    if (canManageAuthPolicy) hrInfoModes.push('policy');
    const activeOrgId = activeSession.orgId || '';
    const bootstrapKey = [
      this._subApp || 'scoring',
      activeOrgId,
      activeSession.contextId || '',
      activeSession.version || 0,
      adminProfile.id || '',
      adminProfile.adminLevel || '',
      access.mode,
      access.revision,
      ['audit', 'scoring'].includes(this._subApp)
        ? Object.keys(actionCapabilities).filter(key => key.startsWith(this._subApp + '.')).sort().join(',') : '',
      this._visibleTabs.join(','),
      hrInfoModes.join(','),
      personalAvailable,
      (adminProfile.permissionKeys || []).slice().sort().join(',')
    ].join('::');

    if (this._bootstrapKey === bootstrapKey && (this._bootstrapPromise || (this._bootstrapComplete && this._subApp !== 'scoring'))) {
      this.clearPermissionCheckGuard();
      this.setData({ permissionChecked: true, permissionNotice });
      return this._bootstrapPromise;
    }
    this._bootstrapKey = bootstrapKey;
    this._bootstrapComplete = false;

    // 读取当前活跃组织名称
    const activeOrgName = activeSession.orgName || '';
    const canRenameOwnOrganization = access.mode === 'enforced' && actionCapabilities['system.organizations.update'] === true;
    const orgFormData = this.data.orgFormData;
    const orgFormVisible = this.data.orgFormVisible && (isSuperAdmin
      || (canRenameOwnOrganization && orgFormData.id === activeOrgId));
    if (this._subApp === 'audit' && this.data.stampForm && this.data.stampForm.id
        && (!allowed(['audit.stamps'], ['audit.stamps.read']) || !allowed(['audit.stamps'], ['audit.stamps.update']))) {
      this.startCreateStamp();
    }
    if (this._subApp === 'audit' && this.data.auditTemplateForm && this.data.auditTemplateForm.id
        && (!allowed(['audit.templates'], ['audit.templates.read']) || !allowed(['audit.templates'], ['audit.templates.update']))) {
      this.startCreateAuditTemplate();
    }

    const canReadScoreResults = allowed(['scoring.results'], ['scoring.results.read']);
    const canReadScoreTasks = allowed(['scoring.results'], ['scoring.tasks.read']);
    const resultViewOptions = [
      ...(canReadScoreResults ? [{ value: 'overview', label: localeCopy.copy_a6f7e5f124 }] : []),
      ...(canReadScoreTasks ? [{ value: 'completion', label: localeCopy.copy_9d954432df }] : [])
    ];
    // 暂离后仅恢复仍有权限的视图。被迫切换时一并清空筛选，避免导出带入隐藏条件。
    const previous = this.data.resultFilters || emptyResultFilters();
    const retained = resultViewOptions.find(item => item.value === previous.viewMode);
    const resultView = retained || resultViewOptions[0];
    const resultFilters = retained ? previous : { ...emptyResultFilters(), viewMode: resultView ? resultView.value : 'overview' };
    const resultSortOptions = [
      { value: 'score_desc', label: localeCopy.copy_60c630a885 },
      { value: 'name_asc', label: localeCopy.copy_99f2be3030 },
      { value: 'department_asc', label: localeCopy.copy_d379421477 },
      { value: 'workGroup_asc', label: localeCopy.copy_8438adbb77 }
    ];
    this.clearPermissionCheckGuard();
    this.setData({
      user: adminProfile,
      heroTone: activeRole === 'admin' ? 'admin' : 'blue',
      authorizationEnforced: access.mode === 'enforced',
      actionCapabilities,
      ...(this._subApp === 'audit' ? emptyAuditDirectories() : {}),
      hasPermission: this._visibleTabs.length > 0,
      permissionNotice,
      objectivePending: false,
      permissionChecked: true,
      isSuperAdmin,
      canManageAdmins: canWriteAdmins,
      canReadAdmins,
      canWriteAdmins,
      canReadOrganizations: isSuperAdmin || (access.mode === 'enforced' && actionCapabilities['system.organizations.read'] === true),
      canRenameOwnOrganization,
      orgFormVisible,
      orgFormData: orgFormVisible ? orgFormData : { name: '' },
      canExportScoreResults: allowed(['scoring.results_export'], ['scoring.results.export']),
      canExportScoreTasks: allowed(['scoring.results_export'], ['scoring.tasks.export']),
      canReadScoreResults,
      canCreatePublications: allowed(['scoring.publications'], ['scoring.publications.create']),
      canUpdatePublications: allowed(['scoring.publications'], ['scoring.publications.update']),
      canDeletePublications: allowed(['scoring.publications.delete'], ['scoring.publications.delete']),
      canExportPublications: allowed(['scoring.publications'], ['scoring.publications.export']),
      canReadScoreTasks,
      canRevokeScoreRecords: allowed(['scoring.results_revoke'], ['scoring.results.revoke']),
      canDeleteAuditSubmissions: allowed(['audit.submissions_delete'], ['audit.submissions.delete']),
      canManageHrPeople: allowed(['hr.people'], ['hr.people.create', 'hr.people.update']),
      canDeleteHrPeople: allowed(['hr.people.delete'], ['hr.people.delete']),
      canImportHr: allowed(['hr.import'], ['hr.import.create']),
      canReviewHrProfile: allowed(['hr.profile_review'], ['hr.profileReview.approve']),
      canBrowseHrInfo,
      canManageDirectory,
      canUseHrProfiles,
      hrInfoModes,
      hrInfoMode: hrInfoModes.includes(this.data.hrInfoMode) ? this.data.hrInfoMode : (hrInfoModes[0] || ''),
      canManageHrProfileTemplates: allowed(['hr.profile_templates.manage'], ['hr.profileTemplates.create', 'hr.profileTemplates.update']),
      canReadHrProfileTemplates: allowed(['hr.profile_templates.manage', 'hr.profile_templates.select', 'hr.profile_templates.manage.delete'], ['hr.profileTemplates.read', 'hr.profileSelection.read']),
      canCreateHrProfileTemplates: allowed(['hr.profile_templates.manage'], ['hr.profileTemplates.create']),
      canUpdateHrProfileTemplates: allowed(['hr.profile_templates.manage'], ['hr.profileTemplates.update']),
      canDeleteHrProfileTemplates: allowed(['hr.profile_templates.manage.delete'], ['hr.profileTemplates.delete']),
      canSelectHrProfileTemplate: allowed(['hr.profile_templates.select'], ['hr.profileSelection.update']),
      canReadHrProfileApplicability: allowed(['hr.profile_templates.select'], ['hr.profileSelection.read', 'hr.profileSelection.update']),
      canReadProfileMigration: allowed(['hr.people', 'hr.profile_review'], ['hr.profileMigration.read']),
      canRequestProfileMigration: allowed(['hr.people', 'hr.profile_review'], ['hr.profileMigration.request']),
      canApproveProfileMigration: allowed(['hr.people', 'hr.profile_review'], ['hr.profileMigration.approve']),
      canExecuteProfileMigration: allowed([], ['hr.profileMigration.execute']),
      canVerifyIdentity: allowed(['auth.identity.verify'], ['auth.identity.verify']),
      canReadAuthGovernance,
      canEditAuthPolicy: allowed(['auth.policy.manage'], ['auth.policy.update']),
      canRecoverAccounts: allowed(['auth.accounts.recover'], ['auth.recovery.update']),
      canGlobalAccountManage: allowed(['auth.accounts.global_manage'], ['auth.accounts.update']),
      canManageAuthPolicy,
      currentOrganizationId: activeOrgId,
      currentOrganizationName: activeOrgName || this.data.currentOrganizationName,
      resultViewOptions,
      resultViewLabel: resultView ? resultView.label : '',
      resultFilters,
      resultSortOptions,
      resultSortLabel: (resultSortOptions.find(item => item.value === resultFilters.sortMode) || resultSortOptions[0]).label,
      adminLevelOptions: isSuperAdmin ? [localeCopy.copy_fd31650797, localeCopy.copy_ccd219e5f1] : [localeCopy.copy_fd31650797],
      adminLevelValues: isSuperAdmin ? ['admin', 'super_admin'] : ['admin']
    });
    // 本次判定已经拿到完整角色资料，补取额度重置，供后续进入或切换角色时再用。
    this._adminProfileRetryUsed = false;

    const loadSubApp = async () => {
      const visibleTabs = (this._visibleTabs || []).filter(tab => tab !== 'rules' || this.data.subjectiveAvailable);
      if (!visibleTabs.length) return;
      if (this._subApp === 'audit') {
        if (access.mode !== 'enforced' && visibleTabs.indexOf('auditTemplates') >= 0) {
          await Promise.all([this.loadDepartmentList(), this.loadIdentityList(), this.loadHrList()]);
          await this.loadWorkGroupList();
        }
        const auditLoads = [];
        if (visibleTabs.indexOf('auditTemplates') >= 0) {
          auditLoads.push(this.loadAuditFlowTemplates(), this.loadAuditEditorData());
        }
        if (visibleTabs.indexOf('auditStamps') >= 0) auditLoads.push(this.loadStamps());
        if (visibleTabs.indexOf('auditSubmissions') >= 0) auditLoads.push(this.loadAuditSubmissions());
        if (visibleTabs.indexOf('auditVerification') >= 0) auditLoads.push(this.loadVerificationPermissions());
        await Promise.all(auditLoads);
        return;
      }

      if (this._subApp === 'hr') {
        const needsHrDirectory = visibleTabs.indexOf('hrInfo') >= 0;
        const canBrowseHr = canBrowseHrInfo;
        // 成员目录已包含当前页签所需的字典读取。加载职能组前须先取得部门。
        if (needsHrDirectory && canBrowseHr) {
          await Promise.all([this.loadDepartmentList(), this.loadIdentityList()]);
          await this.loadWorkGroupList();
        } else if (this.data.activeTab === 'departments') {
          await this.loadDepartmentList();
        } else if (this.data.activeTab === 'identities') {
          await this.loadIdentityList();
        } else if (this.data.activeTab === 'workGroups') {
          await this.loadDepartmentList(true);
          await this.loadWorkGroupList();
        }
        const canUseTemplates = allowed(['hr.profile_templates.manage', 'hr.profile_templates.select'], ['hr.profileTemplates.read', 'hr.profileSelection.read']);
        if (visibleTabs.indexOf('hrInfo') >= 0 && canBrowseHr && !this._csvImportActive && !this.data.showCsvMappingDialog && !this.data.showHrImportPreview) {
          await Promise.all([this.loadHrList(), this.loadHrProfileAdminData()]);
        }
        if (needsHrDirectory && !canBrowseHr && canReadAuthGovernance) {
          await this.loadHrGovernanceDirectory();
        }
        if (visibleTabs.indexOf('hrTemplates') >= 0 && canUseTemplates) await this.loadHrProfileTemplates();
        if (visibleTabs.indexOf('hrInfo') >= 0 && this.data.hrInfoMode === 'policy') {
          await this.loadAuthPolicy().catch(() => {});
        }
        this.updateHrFormOptions();
        if (this._requestedHrId && canBrowseHr) {
          const hrId = this._requestedHrId; this._requestedHrId = '';
          await this.openHrPersonDetail({ currentTarget: { dataset: { hrId } } });
        }
        return;
      }

      if (this._subApp === 'system') {
        const systemLoads = [];
        if (visibleTabs.indexOf('admins') >= 0) {
          systemLoads.push(this.loadAdminList());
          if (canWriteAdmins && adminPermissions.hasAny(adminProfile, ['hr.people'])) {
            systemLoads.push(this.loadHrList());
          }
        }
        if (visibleTabs.indexOf('settings') >= 0) systemLoads.push(this.loadSystemConfig(), this.loadOrganizations());
        await Promise.all(systemLoads);
        return;
      }

      // 个人客观录入由面板独立读取，不得借用其他可见页签的管理权限。
      if (visibleTabs.includes(this.data.activeTab)) return this._refreshActiveOrganizationTab(this.data.activeTab);
    };

    const run = this._tabRun;
    const copied = this._copiedConfiguration;
    this._copiedConfiguration = null;
    const pending = loadSubApp()
      .then(loaded => {
        if (!copied || this._bootstrapPromise !== pending || this._bootstrapKey !== bootstrapKey
          || !this._pageVisible || !orgSession.isCurrent(activeSession) || this._tabRun !== run) return;
        return this.openCopiedConfiguration(copied, loaded);
      })
      .finally(() => {
        if (this._bootstrapKey === bootstrapKey && this._bootstrapPromise === pending) {
          this._bootstrapComplete = true;
          this._bootstrapPromise = null;
        }
      });
    this._bootstrapPromise = pending;
    return pending;
  },

  retryPermissionLoad() {
    this.setData({ permissionNotice: '', permissionChecked: false });
    this.startPermissionCheckGuard();
    return this.bootstrapPage().then(() => {
      if (this._activitySave) return this.resumeActivitySave();
    });
  },

  async openCopiedConfiguration(target, templateListLoaded) {
    if (!target) return;
    const destinations = {
      'hr.departments': ['departments', 'departmentList', 'loadDepartmentList', 'editDepartment'],
      'hr.identities': ['identities', 'identityList', 'loadIdentityList', 'editIdentity'],
      'hr.workGroups': ['workGroups', 'workGroupList', 'loadWorkGroupList', 'editWorkGroup'],
      'scoring.templates': ['templates', 'templateList', 'loadTemplateList', 'editTemplate'],
      'audit.templates': ['auditTemplates', 'auditFlowTemplates', 'loadAuditFlowTemplates', 'editAuditTemplate']
    };
    const destination = destinations[target.kind];
    if (!destination || (this._visibleTabs || []).indexOf(destination[0]) < 0) return;
    const permission = { 'hr.departments': 'hr.departments', 'hr.identities': 'hr.identities', 'hr.workGroups': 'hr.work_groups',
      'scoring.templates': 'scoring.templates', 'audit.templates': 'audit.templates' }[target.kind];
    if (!adminPermissions.hasAny(this.data.user, [permission, target.kind + '.update'])) return;
    const snapshot = orgSession.getSnapshot();
    if (target.kind === 'scoring.templates') {
      if (this.data.activeTab !== 'templates' || !templateListLoaded) return;
    } else {
      await this[destination[2]]();
    }
    if (!this._pageVisible || this.sessionIdentityChanged(snapshot)) return;
    const managedList = { departments: 'managedDepartmentList', identities: 'managedIdentityList', workGroups: 'managedWorkGroupList' }[destination[0]];
    const listKey = this.data.authorizationEnforced && managedList ? managedList : destination[1];
    const index = (this.data[listKey] || []).findIndex(row => row.id === target.id);
    if (index < 0) return;
    this[destination[3]]({ currentTarget: { dataset: { index, id: target.id } } });
  },

  setLoading(key, value) {
    this.setData({
      loadingMap: {
        ...this.data.loadingMap,
        [key]: value
      }
    });
  },

  onDirectoryBusyChange(e) { this.setData({ directoryBusy: Boolean(e.detail.busy) }); },

  onDirectoryPickerChange(e) { this.setData({ directoryPickerVisible: Boolean(e.detail.visible) }); },

  switchHrInfoMode(e) {
    if (this.data.directoryBusy) return;
    const mode = String(e.currentTarget.dataset.mode || 'profiles');
    if (!this.data.hasPermission || this.data.activeTab !== 'hrInfo' || mode === this.data.hrInfoMode ||
        !this.data.hrInfoModes.includes(mode)) return;
    this.setData({ hrInfoMode: mode });
    if (mode === 'directory') return;
    if (mode === 'policy') {
      this.loadAuthPolicy().catch(() => {
        utils.showShortToast(localeCopy.copy_439c4fcf37);
      });
    } else if (this.data.canBrowseHrInfo) {
      this.loadHrList();
      this.loadHrProfileAdminData();
    } else if (this.data.canReadAuthGovernance) {
      this.loadHrGovernanceDirectory();
    }
  },

  openAssignmentNatures() {
    if (!this._pageVisible || !this.data.authorizationEnforced || !this.data.actionCapabilities['hr.assignmentNatures.read']) return;
    navigateToTrustedRoute('/subpackages/org/pages/assignmentNatures/assignmentNatures');
  },

  // 目录、规则及结果读取不持有导航锁。其余操作默认保护，避免切走时中断保存。
  scoringOperationPending() {
    const reads = ['activities', 'templates', 'departments', 'identities', 'workGroups', 'rules', 'results', 'publications'];
    const flags = this.data.loadingMap || {};
    return Object.keys(flags).some(key => flags[key] && !reads.includes(key));
  },

  switchTab(e) {
    if (this.data.objectiveBusy || this.data.directoryBusy) return;
    if (this.data.scoringWorkspace ? this.scoringOperationPending() : Object.values(this.data.loadingMap || {}).some(Boolean)) return;
    const { tab } = e.currentTarget.dataset;
    if (TAB_LIST.indexOf(tab) === -1) {
      return;
    }
    if (this._visibleTabs && this._visibleTabs.indexOf(tab) === -1) {
      return;
    }
    if (this.data.scoringWorkspace && this.data.activeTab === tab) return;
    // 仅忽略对已完整加载的当前成员列表的重复点击。部分失败、切换上下文后仍可重新读取。
    if (tab === 'hrInfo' && this.data.activeTab === tab && this.data.hrInfoMode === 'profiles'
        && this.data.hrDirectoryComplete && orgSession.isRequestCurrent(this, this._hrDirectoryRequest)
        && (!this.data.canBrowseHrInfo || !this._hrListLoadFailed)
        && (!this.data.canReadAuthGovernance || (this._hrGovernanceRowsComplete && !this.data.hrGovernanceUnavailable))) return;
    this._tabRun = (this._tabRun || 0) + 1;
    this.setData({
      activeTab: tab,
      ...(this._activityPicker ? this.activityPickerReset() : {}),
      ...(tab === 'rules' && this.data.activeTab !== tab
        ? { objectiveEditing: false, objectiveReady: false, objectiveCategories: [], objectiveByRule: {} } : {})
    });
    if (needsScoringDirectory(tab, this.data.authorizationEnforced)) {
      return loadScoringTab(this, tab, true);
    }
    if (tab === 'hrInfo' && this.data.hrInfoMode !== 'directory') {
      if (this.data.hrInfoMode === 'policy') {
        this.loadAuthPolicy().catch(() => {
          utils.showShortToast(localeCopy.copy_439c4fcf37);
        });
      } else {
        if (this.data.canBrowseHrInfo && !this._csvImportActive && !this.data.showCsvMappingDialog && !this.data.showHrImportPreview) {
          this.loadHrProfileAdminData();
          this.loadHrList();
        } else if (this.data.canReadAuthGovernance) {
          this.loadHrGovernanceDirectory();
        }
      }
      this.updateHrFormOptions();
    }
    if (tab === 'hrTemplates') {
      this.loadHrProfileTemplates();
    }
    if (tab === 'departments') {
      this.loadDepartmentList();
    }
    if (tab === 'workGroups') {
      this.loadDepartmentList(true).then(() => this.loadWorkGroupList());
    }
    if (tab === 'identities') {
      this.loadIdentityList();
    }
    if (tab === 'settings') {
      this.loadSystemConfig();
    }
    if (tab === 'publications') {
      this.loadPublicationActivityOptions();
    }
    // ── Audit tabs ──
    if (tab === 'auditTemplates') {
      this.loadAuditFlowTemplates();
      if (!this.data.auditTemplateDirectoryReady) this.loadAuditEditorData();
    }
    if (tab === 'auditStamps') {
      this.loadStamps();
    }
    if (tab === 'auditSubmissions') {
      this.loadAuditSubmissions();
    }
    if (tab === 'auditVerification') {
      this.loadVerificationPermissions();
    }
  },

  goPortal() {
    wx.redirectTo({
      url: '/subpackages/main/pages/portal/portal'
    });
  },

  wait(ms) {
    return new Promise((resolve) => {
      setTimeout(resolve, ms);
    });
  },

  noop() {},

  // 管理员手动设置认证码有效期：界面按天选择，提交给服务端时换算成小时。
  onVerificationCodeValidityChange(e) {
    const index = Math.min(
      Math.max(Number(e.detail && e.detail.value) || 0, 0),
      VERIFICATION_CODE_VALIDITY_DAYS.length - 1
    );
    this.setData({
      verificationCodeValidityIndex: index,
      verificationCodeHours: VERIFICATION_CODE_VALIDITY_DAYS[index] * 24
    });
  },

  async _ensureDepartmentsLoaded() {
    if (this.data.departmentList && this.data.departmentList.length) return;
    const result = await this.callCloud('listDepartments');
    if (result.status === 'success') {
      this.setData({ departmentList: result.departments || [] });
    }
  },

  async _ensureIdentitiesLoaded() {
    if (this.data.identityList && this.data.identityList.length) return;
    const result = await this.callCloud('listIdentities');
    if (result.status === 'success') {
      this.setData({ identityList: result.identities || [] });
    }
  },

  async _ensureWorkGroupsLoaded() {
    if (this.data.workGroupList && this.data.workGroupList.length) return;
    const result = await this.callCloud('listWorkGroups');
    if (result.status === 'success') {
      const items = (result.workGroups || []).map((item) => {
        const department = this.data.departmentList.find(d => (
          d.id === item.departmentId || d.code === item.departmentCode
        ));
        return {
          ...item,
          departmentCode: item.departmentCode || (department ? department.code : ''),
          departmentName: item.departmentName || (department ? department.name : '')
        };
      });
      this.setData({ workGroupList: items });
    }
  },

  updateDetailWorkGroupOptions(deptId) {
    const id = deptId || this.data.detailHrValues._departmentId || (this.data.detailHrProfile || {}).departmentId || '';
    if (!id) {
      this.setData({ detailWorkGroupOptions: [localeCopy.copy_54e953f1bb], detailWorkGroupValue: 0 });
      return;
    }
    const idStr = String(id);
    const wgs = this.data.workGroupList
      .filter(w => String(w.departmentId) === idStr)
      .map(w => w.name);
    const options = [localeCopy.copy_54e953f1bb, ...wgs];
    const wgName = this.data.detailHrValues._workGroupName || '';
    const wgIdx = options.indexOf(wgName);
    this.setData({
      detailWorkGroupOptions: options,
      detailWorkGroupValue: wgIdx >= 0 ? wgIdx : 0
    });
  },

  _ensureDetailFormOptions() {
    this.setData({
      departmentOptions: this.data.departmentList.map(item => item.name),
      identityOptions: this.data.identityList.map(item => item.name)
    });
  },

  _syncDetailPickerValues() {
    const vals = this.data.detailHrValues || {};
    const deptValue = this.data.departmentOptions.indexOf(vals._departmentName);
    const identityValue = this.data.identityOptions.indexOf(vals._identityName);

    const fieldValues = { ...(this.data.detailFieldValues || {}) };
    const template = this.data.detailHrTemplate;
    if (template && template.fields) {
      template.fields.forEach(f => {
        if (f.type === 'sequence' && Array.isArray(f.options)) {
          const idx = f.options.indexOf(vals[f.id]);
          fieldValues[f.id] = idx >= 0 ? idx : 0;
        }
      });
    }

    this.setData({
      detailDepartmentValue: deptValue >= 0 ? deptValue : 0,
      detailIdentityValue: identityValue >= 0 ? identityValue : 0,
      detailFieldValues: fieldValues
    });
  },

  escapeCsvCell(value) {
    let s = String(value == null ? '' : value);
    if (s.indexOf(',') !== -1 || s.indexOf('"') !== -1 || s.indexOf('\n') !== -1 || s.indexOf('\r') !== -1) {
      s = '"' + s.replace(/"/g, '""') + '"';
    }
    return s;
  }
  }
});
