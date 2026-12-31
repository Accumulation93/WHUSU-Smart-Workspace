// 由 scripts/sync-shared-modules.js 从唯一源生成，请勿直接修改；修改唯一源后重新运行 node scripts/sync-shared-modules.js --write
'use strict';

/**
 * 接口调用约定唯一源。
 *
 * 小程序和网页对同一批接口有相同约定：哪些写入必须带请求标识才能避免重复提交，
 * 哪些是登录前就能调用的入口。副本由 scripts/sync-shared-modules.js 生成，
 * 修改唯一源后必须运行 node scripts/sync-shared-modules.js --write。
 */

// 重复提交会产生重复业务的写入接口：客户端必须带上本次请求的标识。
const IDEMPOTENT_WRITE_APIS = Object.freeze({
  submitScoreRecord: true,
  startAuditSubmission: true,
  startAdHocAudit: true,
  createVenueBooking: true,
  createAdminVenueBooking: true,
  deleteHrMembershipPermanently: true,
  deletePersonPermanently: true
});

// 会话入口：调用时客户端可能还没有可比较的工作角色，服务端按登录前的规则处理。
const AUTH_ENTRY_APIS = Object.freeze({
  verifyIdentityCard: true,
  getTimeConfig: true,
  'auth/wechat/session': true,
  'auth/claims': true,
  'auth/claims/verify': true,
  'auth/claims/redeem': true,
  'auth/password/session': true,
  'auth/recovery/start': true,
  'auth/recovery/complete': true
});

// 经逐路由核对的只读接口；未登记不推测为只读。
const READ_ONLY_APIS = Object.freeze({
  listObjectiveScoreItems: true,
  getObjectiveScoreOptions: true,
  parseObjectiveScoreFile: true,
  listScoreActivities: true,
  listAccessibleScoreActivities: true,
  getLatestPublishedScoreActivity: true,
  getPublicResults: true,
  getPublicMeritList: true,
  getCurrentScoreActivity: true,
  getScoreResults: true,
  getRateTargets: true,
  getScoreFormData: true,
  listDepartments: true,
  listIdentities: true,
  listWorkGroups: true,
  getSystemConfig: true,
  listOrganizations: true,
  getCurrentOrganization: true,
  listMyOrganizations: true,
  'admin/listMyOrganizations': true,
  'auth/contexts': true,
  'auth/security': true,
  'admin/auth/security': true,
  'admin/auth/audit': true,
  getMyAdminPermissions: true,
  listPermissionManagedAdmins: true,
  getAdminPermissionDetail: true,
  listAdmins: true,
  getAdminAccountCandidates: true,
  getHrPersonDetail: true,
  listHrInfo: true,
  listHrGovernance: true,
  previewHrMemberDeletion: true,
  previewPersonIdentityCorrection: true,
  listPersonIdentities: true,
  listHrProfileAdminData: true,
  getOrganizationPeopleOverview: true,
  previewAuthorizationRule: true,
  previewAuthorizationRuleDeletion: true,
  previewAuthorizationScheme: true,
  previewAuthorizationDelegation: true,
  previewAuthorizationDelegationDeletion: true,
  listCrossOrgMigrationRequests: true,
  getPersonOrgProfiles: true,
  previewAuditSubmissionDeletion: true,
  previewVenueBookingDeletion: true,
  listVenues: true,
  listVenuesForBooking: true,
  listMyVenueBookings: true,
  listVenueApprovalHistory: true,
  getVenueApprovalHistoryDetail: true,
  listVenueApproverCandidates: true,
  listAllVenueBookings: true,
  getVenueSchedule: true,
  getVenueApprovalFlowOptions: true,
  listVenueBookingPurposes: true,
  listVenueOpenRules: true,
  listVenueActivityRules: true,
  getVenueRuleCandidates: true,
  listVenueBookingRules: true,
  listVenueApprovalFlows: true,
  getHrProfileTemplateSwitchContext: true,
  previewHrProfileTemplateSwitch: true,
  getCrossOrgMigrationContext: true,
  previewCrossOrgMigration: true,
  getAuditTemplateEditorData: true,
  listAuditVerificationCandidates: true,
  listAuditFlowTemplates: true,
  listAvailableFlowTemplates: true,
  previewTemplateSteps: true,
  listMySubmissions: true,
  listPendingApprovals: true,
  listMyApprovalHistory: true,
  getSubmissionDetail: true,
  listMySignatures: true,
  listMyStamps: true,
  listDirectApprovalStamps: true,
  listStamps: true,
  getMyStampImage: true,
  getUserHrProfile: true,
  listHrProfileTemplates: true,
  getHrImportPreview: true,
  getHrImportResult: true,
  getHrImportMetadata: true,
  getCalendarConfiguration: true,
  getCalendarRules: true,
  getCalendar: true,
  getCalendarParticipants: true,
  exportCalendar: true,
  getVenueActivityParticipantConfiguration: true,
  getCurrentAuthorizationAccess: true,
  listAuthorizedDictionary: true,
  getAuthorizationManagement: true,
  getEffectiveAuthorization: true,
  listAssignmentNatures: true,
  getAuthorizationCandidates: true,
  getAuthorizationSchemeVersions: true,
  listSharedOrganizationConfigurations: true,
  getOrganizationConfigurationDraft: true,
  getOrganizationConfigurationWorkspace: true,
  getOrganizationConfigurationCandidates: true,
  getOrganizationConfigurationBatchWorkspace: true,
  getOrganizationConfigurationBatch: true,
  getOrganizationConfigurationBatchCandidates: true,
  prepareOrganizationConfigurationBatch: true,
  getContactDirectory: true,
  getContactDirectoryConfiguration: true,
  resolvePersonLinks: true,
  getMyIdentityCard: true,
  getIdentityCardPolicy: true,
  getHrProfileFieldApplicability: true,
  verifyIdentityCard: true,
  getMessageOverview: true,
  listTodos: true,
  getTodoCount: true,
  listNotifications: true,
  getNotificationUnreadCount: true
});

function isReadOnly(name, data) {
  const api = String(name || '');
  if (READ_ONLY_APIS[api] === true) return true;
  if (api === 'importObjectiveScores') return Boolean(data && data.confirm === false);
  const value = data && data.action;
  const action = value == null ? '' : String(value).trim();
  if (api === 'admin/auth/claims') return ['', 'list', 'eligible'].includes(action);
  if (api === 'admin/auth/recoveries') return ['', 'list', 'eligible_accounts'].includes(action);
  if (api === 'admin/auth/accounts') return ['', 'list'].includes(action);
  if (api === 'admin/auth/policy') return action === 'get';
  return false;
}

function isIdempotentWrite(name) {
  return IDEMPOTENT_WRITE_APIS[String(name || '')] === true;
}

function isAuthEntry(name) {
  return AUTH_ENTRY_APIS[String(name || '')] === true;
}

const sharedModule = Object.freeze({
  IDEMPOTENT_WRITE_APIS,
  AUTH_ENTRY_APIS,
  READ_ONLY_APIS,
  isReadOnly,
  isIdempotentWrite,
  isAuthEntry
});

export { IDEMPOTENT_WRITE_APIS, AUTH_ENTRY_APIS, READ_ONLY_APIS, isReadOnly, isIdempotentWrite, isAuthEntry };
export default sharedModule;
