const localeCopy = require('../locales/zh-CN/generated/utils/adminPermissions');
const { callFunction, createResultError, createLocalError } = require('./api');
const { managementTabAllowed, hasCapability } = require('./authorizationAccessView');
const { canOpenAuthorization } = require('./authorizationEntryView');

const TAB_PERMISSION_MAP = {
  activities: ['scoring.activities'],
  templates: ['scoring.templates'],
  rules: ['scoring.rules'],
  results: ['scoring.results'],
  publications: ['scoring.publications'],
  hrInfo: ['hr.directory.manage', 'hr.people', 'hr.import', 'hr.profile_review', 'auth.identity.verify', 'auth.accounts.recover', 'auth.accounts.global_manage', 'auth.policy.manage'],
  hrAccounts: ['auth.identity.verify', 'auth.accounts.recover', 'auth.accounts.global_manage', 'auth.policy.manage'],
  hrTemplates: ['hr.profile_templates.manage', 'hr.profile_templates.select'],
  departments: ['hr.departments'],
  workGroups: ['hr.work_groups'],
  identities: ['hr.identities'],
  admins: ['system.admin_accounts.read', 'system.admin_accounts.write'],
  settings: ['system.settings', 'system.organizations'],
  auditTemplates: ['audit.templates'],
  auditStamps: ['audit.stamps'],
  auditSubmissions: ['audit.submissions', 'audit.submissions_delete'],
  auditVerification: ['audit.verification']
};

const VENUE_TAB_PERMISSION_MAP = {
  venue: ['venue.resources', 'venue.approvals', 'venue.approvals.delete'],
  bookings: ['venue.bookings', 'venue.approvals', 'venue.bookings_delete'],
  pending: ['venue.approvals'],
  purposes: ['venue.purposes']
};

const PORTAL_PERMISSION_MAP = {
  scoring: ['scoring.activities', 'scoring.templates', 'scoring.rules', 'scoring.results', 'scoring.publications'],
  hr: ['hr.directory.manage', 'hr.people', 'hr.import', 'hr.profile_review', 'hr.profile_templates.manage', 'hr.profile_templates.select', 'hr.departments', 'hr.work_groups', 'hr.identities', 'auth.identity.verify', 'auth.accounts.recover', 'auth.accounts.global_manage', 'auth.policy.manage'],
  system: ['system.admin_accounts.read', 'system.admin_accounts.write', 'system.settings', 'system.organizations'],
  audit: ['audit.templates', 'audit.stamps', 'audit.submissions', 'audit.submissions_delete', 'audit.verification'],
  venue: ['venue.resources', 'venue.bookings', 'venue.bookings_delete', 'venue.approvals', 'venue.purposes'],
};

function getAdminProfile() {
  // 权限判断只认当前已激活会话。roleProfiles 仅保留给尚未迁移页面展示，
  // 不能在组织切换后反向覆盖当前管理员角色。
  return require('./authContext').getRuntimeProfile('admin');
}

function hasAny(profile, keys) {
  if (!profile) return false;
  if (profile.authorizationAccessUnavailable) return false;
  if (profile.adminLevel === 'super_admin') return true;
  if (profile.authorizationAccess && profile.authorizationAccess.mode === 'enforced') {
    return (keys || []).some(key => hasCapability(profile.authorizationAccess, key, true));
  }
  const permissions = profile.permissions;
  // 普通管理员权限状态缺失时默认拒绝，等待服务端刷新后再开放入口。
  if (!permissions || typeof permissions !== 'object') return false;
  return (keys || []).some(function(key) { return permissions[key] === true; });
}

function canAccessPermissionSystem(profile) {
  if (!profile) return false;
  if (profile.authorizationAccessUnavailable) return false;
  if (profile.authorizationAccess && profile.authorizationAccess.mode === 'enforced') {
    return canOpenAuthorization(profile.authorizationAccess);
  }
  if (profile.adminLevel === 'super_admin') return true;
  return profile.adminLevel === 'admin'
    && Boolean(profile.canAccessPermissionSystem
      || (profile.permissions && profile.permissions['permissions.manage_regular_admins']));
}

function savePermissionState(result, expectedSnapshot) {
  const orgSession = require('./orgSession');
  const snapshot = orgSession.getSnapshot();
  if (expectedSnapshot && !orgSession.isCurrent(expectedSnapshot)) return null;
  if (snapshot.role !== 'admin') return null;
  const current = require('./authContext').getRuntimeProfile('admin');
  if (!current) return null;
  // 真机上紧凑会话里的组织可能还没落盘；此时用资料里的组织兜底：只有在我们
  // 确知当前组织、且与权限目录返回的组织不一致时才丢弃，避免切换组织后套用
  // 旧权限，也避免组织未知时把管理员的权限目录整体丢掉。
  const knownOrgId = String(snapshot.orgId || '') || String(current.organizationId || '');
  if (result.organizationId && knownOrgId && String(result.organizationId) !== knownOrgId) return null;
  const profile = Object.assign({}, current, {
    adminLevel: result.adminLevel || current.adminLevel,
    permissions: result.permissions || {},
    permissionKeys: result.permissionKeys || [],
    canAccessPermissionSystem: Boolean(result.canAccessPermissionSystem),
    authorizationAccess: result.authorizationAccess || null,
    authorizationAccessUnavailable: result.authorizationAccessUnavailable === true
  });
  return require('./authContext').updateRuntimeProfile('admin', profile);
}

// 门户的两项请求同时发出。仅同一超级管理员、同一次显示且权限未变化时共用入口结果。
function samePortalPermissions(snapshot, result) {
  const profile = require('./authContext').getRuntimeProfile('admin');
  if (!profile || profile.identityModel !== 'unified' || profile.adminLevel !== 'super_admin'
      || result.adminLevel !== profile.adminLevel || result.organizationId !== snapshot.orgId
      || result.canAccessPermissionSystem !== true || !Array.isArray(result.permissionKeys)
      || !result.permissionKeys.length || !result.permissions
      || !result.permissionKeys.every(key => result.permissions[key] === true)) return false;
  const keys = profile.permissionKeys || [];
  // 登录回包用 * 表示超级管理员。后续回包包含完整权限列表。
  if (keys.length === 1 && keys[0] === '*') return true;
  return profile.canAccessPermissionSystem === true && keys.length === result.permissionKeys.length
    && keys.every(key => result.permissions[key] === true);
}

async function refreshMyPermissions(firstRead) {
  const orgSession = require('./orgSession');
  const expectedSnapshot = orgSession.getSnapshot();
  const current = () => orgSession.isCurrent(expectedSnapshot) && (!firstRead || firstRead.current());
  let result;
  try {
    result = await callFunction({ name: 'getMyAdminPermissions', data: {} });
    if (!current()) return null;
    if (!result || result.status !== 'success') {
      throw createResultError(result, localeCopy.copy_e52119b17e);
    }
    let access;
    if (firstRead && samePortalPermissions(expectedSnapshot, result)) {
      const entry = await firstRead.access;
      if (!current()) return null;
      if (entry && entry.mode === 'enforced' && entry.role === expectedSnapshot.role
          && entry.organizationId === expectedSnapshot.orgId && entry.contextId === expectedSnapshot.contextId) {
        access = entry;
      }
    }
    if (!access) access = await require('./authorizationAccess').readCurrentAuthorizationAccess();
    if (!current()) return null;
    if (!access) throw createLocalError(localeCopy.copy_e52119b17e);
    return savePermissionState(Object.assign({}, result, { authorizationAccess: access }), expectedSnapshot);
  } catch (error) {
    if (current()) savePermissionState(Object.assign({}, result, { authorizationAccess: null, authorizationAccessUnavailable: true }), expectedSnapshot);
    throw error;
  }
}

function filterTabs(tabs, profile, map) {
  if (profile && profile.authorizationAccessUnavailable) return [];
  if (profile && profile.authorizationAccess && profile.authorizationAccess.mode === 'enforced') {
    return (tabs || []).filter(tab => managementTabAllowed(profile.authorizationAccess, tab));
  }
  const permissionMap = map || TAB_PERMISSION_MAP;
  return (tabs || []).filter(function(tab) {
    if (tab === 'assignmentNatures') return false;
    const keys = permissionMap[tab] || [];
    return hasAny(profile, tab === 'pending' || tab === 'bookings' ? keys : keys.concat(keys.map(key => key + '.delete')));
  });
}

function filterPortalCards(cards, profile) {
  return (cards || []).filter(function(card) {
    if (card.key === 'messages' || card.key === 'identitySwitch' || card.key === 'identityCard') return true;
    if (card.key === 'permissions') return canAccessPermissionSystem(profile);
    if (profile && profile.authorizationAccess && profile.authorizationAccess.mode === 'enforced') {
      const tabs = {
        scoring: ['activities', 'templates', 'rules', 'results', 'publications'],
        hr: ['hrInfo', 'hrTemplates', 'departments', 'workGroups', 'identities', 'assignmentNatures'],
        audit: ['auditTemplates', 'auditStamps', 'auditSubmissions', 'auditVerification'],
        system: ['admins', 'settings'], venue: ['venue', 'bookings', 'pending', 'purposes']
      };
      return (tabs[card.key] || []).some(tab => managementTabAllowed(profile.authorizationAccess, tab));
    }
    const keys = PORTAL_PERMISSION_MAP[card.key] || [];
    return hasAny(profile, keys.concat(keys.map(key => key + '.delete')));
  });
}

module.exports = {
  TAB_PERMISSION_MAP,
  VENUE_TAB_PERMISSION_MAP,
  PORTAL_PERMISSION_MAP,
  getAdminProfile,
  hasAny,
  canAccessPermissionSystem,
  refreshMyPermissions,
  filterTabs,
  filterPortalCards
};
