'use strict';

// 显式能力目录。每个动作独立登记；新增动作不会由旧权限名称或通配符自动授权。
// legacy 列只用于迁移比对，发布后的规则保存具体能力键，不在运行时展开这列。
const RESOURCES = [
  { key: 'scoring.activities', legacy: 'scoring.activities', actions: ['read', 'create', 'update'], remove: 'scoring.activities.delete', scopes: ['organization', 'records'], fields: ['name', 'description', 'startDate', 'endDate', 'isCurrent', 'isPaused', 'targetKind', 'objects', 'visibility', 'locationPolicy'] },
  { key: 'scoring.currentActivity', legacy: null, actions: ['read'], scopes: ['organization', 'records'], fields: ['name', 'description', 'startDate', 'endDate', 'isPaused'], businessReadRoles: ['user'] },
  { key: 'scoring.latestPublishedActivity', legacy: null, actions: ['read'], scopes: ['organization', 'records'], fields: ['name'], businessReadRoles: ['user'] },
  { key: 'scoring.templates', legacy: 'scoring.templates', actions: ['read', 'create', 'update'], remove: 'scoring.templates.delete', scopes: ['organization', 'records'], fields: ['name', 'description', 'unknownRatioRules', 'questions'] },
  { key: 'scoring.templates', legacy: null, actions: ['share', 'receive'], scopes: ['organization', 'records'] },
  { key: 'scoring.rules', legacy: 'scoring.rules', actions: ['read', 'create', 'update'], remove: 'scoring.rules.delete', scopes: ['organization', 'records'], fields: ['clauses', 'scorerUnknownRatioPolicy'] },
  { key: 'scoring.results', legacy: 'scoring.results', actions: ['read'] },
  { key: 'scoring.results', legacy: 'scoring.results_export', actions: ['export'] },
  { key: 'scoring.tasks', legacy: 'scoring.results', actions: ['read'] },
  { key: 'scoring.tasks', legacy: 'scoring.results_export', actions: ['export'] },
  { key: 'scoring.participation', legacy: null, actions: ['read', 'create', 'update'], businessReadRoles: ['user'], businessActionRoles: { create: ['user'], update: ['user'] } },
  { key: 'scoring.publishedResults', legacy: null, actions: ['read'], scopes: ['organization', 'records'], businessReadRoles: ['user'] },
  { key: 'scoring.meritSelections', legacy: null, actions: ['read', 'update'], scopes: ['organization', 'records'], businessReadRoles: ['user'], businessActionRoles: { update: ['user'] } },
  { key: 'scoring.results', legacy: 'scoring.results_revoke', actions: ['revoke'], scopes: ['organization', 'records'] },
  { key: 'scoring.publications', legacy: 'scoring.publications', actions: ['read', 'create', 'update'], remove: 'scoring.publications.delete' },
  { key: 'scoring.publications', legacy: 'scoring.publications', actions: ['export'] },
  { key: 'hr.people', legacy: 'hr.people', actions: ['read', 'create', 'update', 'export'], remove: 'hr.people.delete',
    fields: ['name', 'studentId', 'assignments', 'membershipStatus', 'reviewStatus'], adminOnlyFields: ['studentId'], profileFieldKeys: true },
  { key: 'hr.assignments', legacy: 'hr.people', actions: ['create', 'update', 'delete'],
    fields: ['assignmentNature', 'departmentId', 'identityCategoryId', 'workGroupId'] },
  { key: 'hr.import', legacy: 'hr.import', actions: ['read', 'create', 'export'], governance: true },
  { key: 'hr.profileReview', legacy: 'hr.profile_review', actions: ['read', 'approve'],
    fields: ['name', 'studentId', 'assignments', 'membershipStatus', 'reviewStatus'], adminOnlyFields: ['studentId'], profileFieldKeys: true },
  { key: 'hr.profileTemplates', legacy: 'hr.profile_templates.manage', actions: ['read', 'create', 'update'], remove: 'hr.profile_templates.manage.delete', governance: true,
    scopes: ['organization', 'records'] },
  { key: 'hr.profileSelection', legacy: 'hr.profile_templates.select', actions: ['read', 'update'], governance: true, scopes: ['organization'] },
  { key: 'hr.profileMigration', legacy: null, actions: ['read', 'request', 'approve', 'execute'], governance: true, scopes: ['organization'] },
  { key: 'hr.departments', legacy: 'hr.departments', actions: ['read', 'create', 'update'], remove: 'hr.departments.delete', scopes: ['organization', 'records'], fields: ['name', 'description'] },
  { key: 'hr.identities', legacy: 'hr.identities', actions: ['read', 'create', 'update'], remove: 'hr.identities.delete', scopes: ['organization', 'records'], fields: ['name', 'description'] },
  { key: 'hr.workGroups', legacy: 'hr.work_groups', actions: ['read', 'create', 'update'], remove: 'hr.work_groups.delete', scopes: ['organization', 'records'], fields: ['name', 'description', 'departmentId'] },
  { key: 'hr.assignmentNatures', legacy: null, actions: ['read', 'create', 'update', 'delete'] },
  { key: 'hr.departments', legacy: null, actions: ['share', 'receive'], scopes: ['organization', 'records'] },
  { key: 'hr.identities', legacy: null, actions: ['share', 'receive'], scopes: ['organization', 'records'] },
  { key: 'hr.workGroups', legacy: null, actions: ['share', 'receive'], scopes: ['organization', 'records'] },
  { key: 'hr.assignmentNatures', legacy: null, actions: ['share', 'receive'] },
  { key: 'hr.directoryRules', legacy: 'hr.directory.manage', actions: ['read', 'create', 'update', 'delete'], scopes: ['organization', 'records'] },
  { key: 'hr.directoryRules', legacy: null, actions: ['share', 'receive'], scopes: ['organization', 'records'] },
  { key: 'audit.templates', legacy: 'audit.templates', actions: ['read', 'create', 'update'], remove: 'audit.templates.delete', scopes: ['organization', 'records'], fields: ['name', 'description', 'starterConditions', 'steps', 'isActive'] },
  { key: 'audit.templates', legacy: null, actions: ['share', 'receive'], scopes: ['organization', 'records'] },
  { key: 'audit.templateCandidates', legacy: 'audit.templates', actions: ['read'], scopes: ['organization'] },
  { key: 'audit.stamps', legacy: 'audit.stamps', actions: ['read', 'create', 'update'], remove: 'audit.stamps.delete', scopes: ['organization', 'records'], fields: ['name', 'imageData', 'assignedIdentities', 'assignedPeople'] },
  { key: 'audit.stampCandidates', legacy: 'audit.stamps', actions: ['read'], scopes: ['organization'] },
  { key: 'audit.submissions', legacy: 'audit.submissions', actions: ['read'], remove: 'audit.submissions_delete', scopes: ['organization', 'records'], businessReadRoles: ['user'] },
  { key: 'audit.submissions', legacy: null, actions: ['approve'], scopes: ['organization', 'records'], businessActionRoles: { approve: ['user'] } },
  { key: 'audit.submissions', legacy: null, actions: ['create'], scopes: ['organization'], businessActionRoles: { create: ['user'] } },
  { key: 'audit.submissions', legacy: null, actions: ['update', 'cancel'], scopes: ['organization', 'records'], businessActionRoles: { update: ['user'], cancel: ['user'] } },
  { key: 'audit.verification', legacy: 'audit.verification', actions: ['read', 'verify'], scopes: ['organization'] },
  { key: 'audit.verification', legacy: 'audit.verification', actions: ['configure'], scopes: ['organization'], assignmentRetired: true },
  { key: 'venue.resources', legacy: 'venue.resources', actions: ['read', 'create', 'update'], remove: 'venue.resources.delete', scopes: ['organization', 'records'],
    fields: ['name', 'location', 'description', 'imageUrl', 'isActive'], businessReadRoles: ['user', 'admin'] },
  { key: 'venue.schedule', legacy: null, actions: ['read'], scopes: ['organization', 'records'], businessReadRoles: ['user'] },
  { key: 'venue.approvalCandidates', legacy: 'venue.approvals', actions: ['read'], scopes: ['organization'] },
  { key: 'venue.approvalHistory', legacy: 'venue.approvals', actions: ['read'], scopes: ['organization'], businessReadRoles: ['user'] },
  { key: 'venue.bookings', legacy: 'venue.bookings', actions: ['read', 'create'], remove: 'venue.bookings_delete',
    businessReadRoles: ['user', 'admin'], businessActionRoles: { create: ['user'] } },
  { key: 'venue.bookings', legacy: null, actions: ['cancel', 'update'], businessActionRoles: { cancel: ['user'], update: ['user'] } },
  { key: 'venue.bookings', legacy: 'venue.bookings', actions: ['createApproved'], scopes: ['organization'] },
  { key: 'venue.bookings', legacy: 'venue.approvals', actions: ['approve'], businessActionRoles: { approve: ['user'] } },
  { key: 'venue.bookingParticipants', legacy: 'venue.bookings', actions: ['read', 'update'], scopes: ['organization', 'records'],
    businessReadRoles: ['user', 'admin'], businessActionRoles: { update: ['user', 'admin'] } },
  { key: 'venue.activityParticipants', legacy: 'venue.resources', actions: ['read', 'update'], scopes: ['organization', 'records'] },
  { key: 'venue.approvals', legacy: 'venue.approvals', actions: ['read', 'create', 'update'], remove: 'venue.approvals.delete',
    scopes: ['organization', 'records'], fields: ['name', 'allowUserSelect', 'allowDesignateFirst', 'allowDesignateNext', 'steps', 'isActive'] },
  { key: 'venue.approvals', legacy: null, actions: ['share', 'receive'] },
  { key: 'venue.bookingRules', legacy: null, actions: ['read', 'create', 'update', 'delete', 'share', 'receive'], scopes: ['organization', 'records'],
    fields: ['ruleType', 'approverIdentityId', 'approverHrId', 'approverAssignmentId', 'scopeDepartmentId', 'scopeWorkGroupId', 'sortOrder', 'isActive'] },
  { key: 'venue.bookingWindows', legacy: null, actions: ['read', 'create', 'share', 'receive'], scopes: ['organization', 'records'],
    fields: ['openAdvanceMode', 'openAdvanceDays', 'openAdvanceMinutes', 'deadlineAdvanceMode', 'deadlineAdvanceDays', 'deadlineAdvanceMinutes'] },
  { key: 'venue.openRules', legacy: null, actions: ['read', 'create', 'update', 'delete', 'share', 'receive'], scopes: ['organization', 'records'],
    fields: ['name', 'cycleType', 'cycleValues', 'timeStart', 'timeEnd', 'isActive'] },
  { key: 'venue.activityRules', legacy: null, actions: ['read', 'create', 'update', 'delete', 'share', 'receive'], scopes: ['organization', 'records'],
    fields: ['activityName', 'cycleType', 'cycleValues', 'timeStart', 'timeEnd', 'isActive'] },
  { key: 'venue.sharedConfiguration', legacy: null, actions: ['configure'], governance: true, scopes: ['organization', 'records'] },
  { key: 'venue.purposes', legacy: 'venue.purposes', actions: ['read', 'create', 'update'], remove: 'venue.purposes.delete',
    scopes: ['organization', 'records'], fields: ['text', 'sortOrder'], businessReadRoles: ['user'] },
  { key: 'venue.purposes', legacy: null, actions: ['share', 'receive'], scopes: ['organization', 'records'] },
  { key: 'calendar.events', legacy: 'calendar.manage', actions: ['read', 'update', 'cancel'],
    businessReadRoles: ['user', 'admin'], businessActionRoles: { update: ['user', 'admin'], cancel: ['user', 'admin'] } },
  { key: 'calendar.events', legacy: 'calendar.manage', actions: ['create'], scopes: ['organization'], businessActionRoles: { create: ['user', 'admin'] } },
  { key: 'calendar.rules', legacy: 'calendar.rules.manage', actions: ['read', 'create', 'update', 'delete'], scopes: ['organization', 'records'] },
  { key: 'calendar.rules', legacy: null, actions: ['share', 'receive'], scopes: ['organization', 'records'] },
  { key: 'auth.identity', legacy: 'auth.identity.verify', actions: ['read', 'verify'], governance: true, scopes: ['organization'] },
  { key: 'auth.recovery', legacy: 'auth.accounts.recover', actions: ['read', 'update'], governance: true, scopes: ['organization'] },
  { key: 'auth.accounts', legacy: 'auth.accounts.global_manage', actions: ['read', 'update'], governance: true },
  { key: 'auth.accounts', actions: ['freeze', 'unbindWechat', 'resetPassphrase', 'revokePassphrase',
    'revokeSession', 'manageRecoveryCode', 'approveRecovery'], governance: true },
  { key: 'auth.persons', legacy: null, actions: ['delete'], governance: true, scopes: ['organization'] },
  { key: 'auth.audit', legacy: 'auth.accounts.audit', actions: ['read'], governance: true, scopes: ['organization'] },
  { key: 'auth.policy', legacy: 'auth.policy.manage', actions: ['read', 'update'], governance: true, scopes: ['organization'] },
  { key: 'system.adminAccounts', legacy: 'system.admin_accounts.read', actions: ['read', 'export'], governance: true,
    scopes: ['organization', 'records'], fields: ['name', 'adminLevel'] },
  { key: 'system.adminAccounts', legacy: 'system.admin_accounts.write', actions: ['create', 'update', 'delete'], governance: true,
    scopes: ['organization', 'records'], fields: ['name', 'adminLevel'] },
  { key: 'system.settings', legacy: 'system.settings', actions: ['read', 'update'], governance: true,
    scopes: ['organization'], fields: ['timezone', 'currentOrganization'] },
  { key: 'system.organizations', legacy: 'system.organizations', actions: ['read', 'create', 'update', 'delete'],
    governance: true, scopes: ['organization'] },
  { key: 'system.superAdministrators', actions: ['create', 'delete'], scopes: ['organization'] },
  { key: 'system.keys', actions: ['manage'], scopes: ['organization'] },
  { key: 'auth.globalAudit', actions: ['read'], scopes: ['organization'] },
  { key: 'auth.persons', actions: ['merge'], scopes: ['organization'] },
  { key: 'files.tables', legacy: null, actions: ['parse', 'build'], scopes: ['organization'] },
  { key: 'authorization.rules', legacy: null, actions: ['read', 'create', 'update', 'delete'], governance: true },
  { key: 'authorization.schemes', legacy: null, actions: ['read', 'create', 'update', 'publish', 'restore'], governance: true },
  { key: 'authorization.schemes', legacy: null, actions: ['share', 'receive'], governance: true },
  { key: 'authorization.effective', legacy: null, actions: ['read'], governance: true },
  { key: 'authorization.delegations', legacy: null, actions: ['read', 'create', 'update', 'delete'], governance: true, delegation: true },
  // 普通业务既有资格由各领域适配器提供；不能按管理员迁移规则授予。
  { key: 'contacts.entries', legacy: null, actions: ['read'], businessReadRoles: ['user', 'admin'] },
  { key: 'notifications.items', legacy: null, actions: ['read', 'delete'], scopes: ['organization', 'records'],
    businessReadRoles: ['user', 'admin'], businessActionRoles: { delete: ['user', 'admin'] } },
  { key: 'identity.cards', legacy: null, actions: ['read', 'create', 'verify'], scopes: ['organization'],
    businessReadRoles: ['user', 'admin'], businessActionRoles: { create: ['user', 'admin'], verify: ['user', 'admin'] } },
  { key: 'identity.cardPolicy', legacy: null, actions: ['read', 'update'], governance: true, scopes: ['organization'] }
];

// 旧入口的隐含读取逐项映射，不能把删除权扩大成维护权或把日程读取扩大成借用详情。
const LEGACY_ACTIONS = Object.freeze({
  'hr.profileMigration.read': ['hr.people', 'hr.profile_review'],
  'hr.profileMigration.request': ['hr.people', 'hr.profile_review'],
  'hr.profileMigration.approve': ['hr.people', 'hr.profile_review'],
  'files.tables.parse': ['hr.import', 'hr.people', 'hr.profile_review', 'scoring.templates'],
  'files.tables.build': ['hr.import', 'hr.people', 'hr.profile_review', 'scoring.templates',
    'auth.identity.verify', 'auth.accounts.recover', 'auth.accounts.global_manage'],
  'system.organizations.read': ['system.settings'],
  'scoring.activities.read': ['scoring.activities', 'scoring.rules', 'scoring.results', 'scoring.publications',
    'scoring.activities.delete', 'scoring.rules.delete', 'scoring.publications.delete'],
  'scoring.currentActivity.read': ['scoring.activities', 'scoring.rules', 'scoring.results', 'scoring.publications',
    'scoring.activities.delete', 'scoring.rules.delete', 'scoring.publications.delete'],
  'scoring.latestPublishedActivity.read': ['scoring.activities', 'scoring.rules', 'scoring.results', 'scoring.publications'],
  'scoring.templates.read': ['scoring.templates', 'scoring.rules', 'scoring.templates.delete', 'scoring.rules.delete'],
  'scoring.rules.read': ['scoring.rules', 'scoring.rules.delete'],
  'scoring.publications.read': ['scoring.publications', 'scoring.publications.delete'],
  'audit.templates.read': ['audit.templates', 'audit.templates.delete'],
  'audit.templateCandidates.read': ['audit.templates', 'audit.templates.delete'],
  'audit.stamps.read': ['audit.stamps', 'audit.stamps.delete'],
  'audit.stampCandidates.read': ['audit.stamps', 'audit.stamps.delete'],
  'venue.resources.read': ['venue.resources', 'venue.bookings', 'venue.approvals', 'venue.bookings_delete', 'venue.resources.delete', 'venue.approvals.delete'],
  'venue.schedule.read': ['venue.resources', 'venue.bookings', 'venue.resources.delete', 'venue.approvals.delete'],
  'venue.bookings.read': ['venue.bookings', 'venue.approvals', 'venue.bookings_delete'],
  'venue.approvals.read': ['venue.approvals', 'venue.approvals.delete'],
  'venue.bookingRules.read': ['venue.approvals', 'venue.approvals.delete'],
  'venue.bookingRules.create': ['venue.approvals'],
  'venue.bookingRules.update': ['venue.approvals'],
  'venue.bookingRules.delete': ['venue.approvals.delete'],
  'venue.bookingWindows.read': ['venue.approvals', 'venue.approvals.delete'],
  'venue.bookingWindows.create': ['venue.approvals'],
  'venue.openRules.read': ['venue.resources', 'venue.resources.delete', 'venue.approvals.delete'],
  'venue.openRules.create': ['venue.resources'],
  'venue.openRules.update': ['venue.resources'],
  'venue.openRules.delete': ['venue.resources.delete'],
  'venue.activityRules.read': ['venue.resources', 'venue.resources.delete', 'venue.approvals.delete'],
  'venue.activityRules.create': ['venue.resources'],
  'venue.activityRules.update': ['venue.resources'],
  'venue.activityRules.delete': ['venue.resources.delete'],
  'venue.sharedConfiguration.configure': ['venue.resources', 'venue.resources.delete'],
  'venue.purposes.read': ['venue.resources', 'venue.bookings', 'venue.purposes', 'venue.purposes.delete']
});

const SPECIAL_CAPABILITIES = new Map([
  ['system.superAdministrators.create', 'super_administrators'],
  ['system.superAdministrators.delete', 'super_administrators'],
  ['system.adminAccounts.create', 'super_administrators'],
  ['system.adminAccounts.update', 'super_administrators'],
  ['system.adminAccounts.delete', 'super_administrators'],
  ['system.organizations.create', 'organization_lifecycle'],
  ['system.organizations.delete', 'organization_lifecycle'],
  ['system.settings.update', 'system_settings'],
  ['auth.policy.update', 'system_settings'],
  ['system.keys.manage', 'system_keys'],
  ['auth.globalAudit.read', 'global_audit'],
  ['auth.persons.merge', 'global_person'],
  ['auth.persons.delete', 'global_person']
]);
const PERSON_SCOPED_RESOURCES = new Set([
  'auth.accounts', 'auth.identity', 'auth.recovery'
]);
const CATALOG = new Map();
for (const resource of RESOURCES) {
  const actions = resource.remove ? resource.actions.concat('delete') : resource.actions;
  for (const action of actions) {
    const key = resource.key + '.' + action;
    if (CATALOG.has(key)) throw new Error('duplicate_authorization_capability:' + key);
    const legacy = action === 'delete' && resource.remove ? resource.remove : resource.legacy;
    const scopes = resource.scopes || ['organization', 'records', 'self', 'assignmentScope'];
    const specialCategory = SPECIAL_CAPABILITIES.get(key) || null;
    const businessRoles = action === 'read' ? (resource.businessReadRoles || []) : (resource.businessActionRoles?.[action] || []);
    CATALOG.set(key, Object.freeze({ key, resourceType: resource.key, action,
      legacy, legacyKeys: Object.freeze(LEGACY_ACTIONS[key] || (legacy ? [legacy] : [])),
      governance: Boolean(resource.governance), delegation: Boolean(resource.delegation),
      assignmentRetired: resource.assignmentRetired === true,
      classification: specialCategory ? 'special' : 'general', specialCategory,
      // 统一授权下，人事成员查看权包含获准范围内的基础学号；其他操作仍按各自字段授权判断。
      requiresExplicitFields: Object.freeze(key === 'hr.people.read' ? [] : resource.adminOnlyFields || []),
      systemControlled: resource.key === 'authorization.rules' || resource.key === 'authorization.delegations'
        || resource.key === 'authorization.schemes' && !['share', 'receive'].includes(action),
      profileFieldKeys: action !== 'delete' && ['hr.people', 'hr.profileReview'].includes(resource.key),
      businessRoles: Object.freeze(businessRoles), businessOnly: legacy == null && businessRoles.includes('user'),
      scopes: Object.freeze(PERSON_SCOPED_RESOURCES.has(resource.key) ? [...new Set([...scopes, 'people', 'assignmentScope'])] : scopes),
      fields: Object.freeze(action === 'delete' ? [] : (resource.fields || [])), adminOnlyFields: Object.freeze(resource.adminOnlyFields || []) }));
  }
}

// 分配权是正式角色中的普通能力；其业务边界沿用原操作，不能授出系统专属能力。
for (const definition of [...CATALOG.values()]) {
  if (definition.systemControlled || definition.delegation || definition.assignmentRetired || definition.businessOnly
    || definition.classification === 'special') continue;
  const key = 'assign:' + definition.key;
  CATALOG.set(key, Object.freeze({ ...definition, key, action: 'assign',
    allocationCapability: definition.key, legacy: null, legacyKeys: Object.freeze([]),
    businessRoles: Object.freeze([]), governance: true }));
}

function capabilitiesForLegacy(keys) {
  const selected = new Set(keys);
  // 只补既有明确依赖，不能由删除权限取得新增写权限。
  if (selected.has('system.admin_accounts.write')) selected.add('system.admin_accounts.read');
  if (selected.has('audit.submissions_delete')) selected.add('audit.submissions');
  return [...CATALOG.values()].filter(item => item.legacyKeys.some(key => selected.has(key))).map(item => item.key).sort();
}

module.exports = { CATALOG, capabilitiesForLegacy };
