const showActionIssue = require('../../../../../utils/actionFeedback');
const feedback = require('../../../../../locales/zh-CN/requestFeedback');
const localeCopy = require('../../../../../locales/zh-CN/generated/subpackages/scoring/pages/admin/modules/authPersonnelBehavior');
const { callFunction, showShortToast, getErrorText, createResultError, formatAuditTime, formatAuditDetailTime } = require('../../../../../utils/api');
const authContext = require('../../../../../utils/authContext');
const orgSession = require('../../../../../utils/orgSession');
const appToast = require('../../../../../utils/appToast');
const dialogFocus = require('../../../../../utils/dialogFocus');
const dateTime = require('../../../../../utils/dateTime');
const { describeProfile } = require('../../../../../utils/hrProfileStatusView');
const homeCopy = require('../../../../../locales/zh-CN/home').text;
const authorizationCopy = require('../../../../../locales/zh-CN/authorization');
const governanceCopy = authorizationCopy.unified;
const adminCopy = require('../../../../../locales/zh-CN/generated/subpackages/scoring/pages/admin/admin');
const { buildCsv, saveAndShareFile } = require('../../../../../utils/tableFile');

const DIRECTORY_LIMIT = 2000;

function splitPolicyDateTime(value) {
  return value ? dateTime.splitSystemDateTime(value) : { date: '', time: '' };
}

function combinePolicyDateTime(date, time) {
  return date ? dateTime.systemDateTimeToIsoUtc(date, time || '00:00') : '';
}

function decorateClaim(item) {
  return Object.assign({}, item, {
    selected: false,
    createdText: formatAuditTime(String(item.createdAt || ''), item.createdAtReviewStatus),
    expiresText: formatAuditTime(String(item.expiresAt || ''), item.expiresAtReviewStatus)
  });
}

function decorateAccount(item) {
  const labels = {
    verified: localeCopy.copy_8e4abe3d58,
    frozen: localeCopy.copy_ddaba44b59,
    recovery_required: localeCopy.copy_16399ef078
  };
  return Object.assign({}, item, {
    selected: false,
    statusLabel: labels[item.accountStatus] || localeCopy.accountStateUnknown
  });
}

function decorateGovernanceRow(item, selected) {
  const hasGovernance = Boolean(item && item.auth);
  const auth = Object.assign({}, item && item.auth || {});
  const bindingFromAuth = typeof auth.hasActiveBinding === 'boolean'
    ? (auth.hasActiveBinding ? 'bound' : 'unbound') : 'unknown';
  const bindStatus = String(item && item.wxBindStatus || bindingFromAuth);
  let accountState = 'unknown';
  let accountStateText = localeCopy.accountStateUnknown;
  let accountStateClass = 'unbound-chip';
  if (auth.status === 'frozen') {
    accountState = 'frozen';
    accountStateText = localeCopy.copy_f6eb285e87;
    accountStateClass = 'frozen-chip';
  } else if (auth.status === 'recovery_required') {
    accountState = 'recovery_required';
    accountStateText = localeCopy.copy_16399ef078;
    accountStateClass = 'activation-chip';
  } else if (auth.status === 'verified') {
    accountState = 'verified';
    accountStateText = localeCopy.copy_8e4abe3d58;
    accountStateClass = 'current-chip';
  } else if (auth.status === 'pending_verification' && item.accountId === '') {
    accountState = 'unbound';
    accountStateText = localeCopy.accountNotCreated;
  } else if (auth.status === 'pending_verification' && typeof item.accountId === 'string' && item.accountId.trim()) {
    accountState = 'pending_verification';
    accountStateText = localeCopy.accountPendingVerification;
    accountStateClass = 'activation-chip';
  }
  const verificationText = auth.hasActiveClaimCode || auth.hasActiveInvite
    ? localeCopy.copy_ddd0a0c28a
    : auth.hasPendingClaim
      ? localeCopy.copy_2b6803bda1
      : auth.hasBindingHistory
        ? localeCopy.copy_4c36a79f14
        : localeCopy.copy_202391487f;
  const recoveryText = auth.hasRecoveryCode
    ? localeCopy.copy_2e5c18ad5a
    : item && item.accountId
      ? localeCopy.copy_a2c1301ea7
      : localeCopy.copy_2f9c8ba49c;
  return Object.assign({}, item, {
    // 合并人事资料时会再次整理此行，缺失的账号数据不能被空对象替代。
    auth: hasGovernance ? auth : null,
    wxBindStatus: bindStatus,
    governanceAvailable: hasGovernance,
    selected: Boolean(selected),
    accountState,
    accountStateText,
    accountStateClass,
    verificationText,
    recoveryText,
    showVerificationStatus: accountState === 'unbound' || accountState === 'pending_verification',
    canIssueVerification: Boolean(hasGovernance && auth.status === 'pending_verification'
      && (auth.hasPendingClaim || !auth.hasBindingHistory)),
    canRevokeVerification: Boolean(hasGovernance && (auth.hasActiveClaimCode || auth.hasActiveInvite)),
    canIssueRecovery: Boolean(hasGovernance && item && item.accountId && auth.status !== 'frozen'),
    canRevokeRecovery: Boolean(hasGovernance && item && item.accountId && auth.hasRecoveryCode && auth.status !== 'frozen'),
    canUnbindWechat: Boolean(hasGovernance && item && item.personId && (bindStatus === 'bound' || auth.hasActiveBinding)),
    canSelectForAuth: Boolean(hasGovernance && (
      (auth.hasPendingClaim || !auth.hasBindingHistory)
      || (item && item.accountId && auth.status !== 'frozen')
    ))
  });
}

function matchesKeyword(item, keyword) {
  if (!keyword) return true;
  const text = [item.name, item.studentId, item.organizationName,
    item.requestedOrganizationName, item.departmentName, item.identityName,
    item.workGroupName].filter(Boolean).join(' ').toLowerCase();
  return text.indexOf(keyword.toLowerCase()) >= 0;
}

function uniquePeople(rows) {
  const seen = new Set();
  return (rows || []).filter(function(item) {
    const id = String(item.personId || '');
    if (!id || seen.has(id)) return false;
    seen.add(id);
    return true;
  });
}

function splitIntoBatches(ids, size) {
  const rows = Array.from(new Set((ids || []).map(String).filter(Boolean)));
  const batches = [];
  for (let index = 0; index < rows.length; index += size) {
    batches.push(rows.slice(index, index + size));
  }
  return batches;
}

async function runBatchedAuthAction(options) {
  const assertCurrent = () => {
    if (options.isCurrent && !options.isCurrent()) {
      const error = new Error('auth_batch_context_changed');
      error.silent = true;
      throw error;
    }
  };
  const batches = splitIntoBatches(options.ids, options.batchSize);
  const results = [];
  const completedIds = [];
  const failures = [];
  for (let index = 0; index < batches.length; index += 1) {
    assertCurrent();
    if (options.isCurrent && !options.isCurrent()) break;
    const batchIds = batches[index];
    try {
      const data = Object.assign({}, options.extraData || {}, {
        action: options.action,
        [options.idField]: batchIds
      });
      const result = await callFunction({ name: options.name, data });
      assertCurrent();
      if (result.status !== 'success') {
        const rejected = ['invalid_params', 'forbidden', 'permission_denied', 'auth_failed', 'not_found'].indexOf(result.code || result.status) !== -1;
        failures.push({ ids: batchIds, state: rejected ? 'rejected' : 'unknown' });
        if (options.onOutcome) options.onOutcome(batchIds, rejected ? 'rejected' : 'unknown');
        continue;
      }
      results.push(result);
      const issuedKey = options.idField === 'claimIds' ? 'claimId' : options.idField === 'personIds' ? 'personId' : 'accountId';
      const issuedIds = options.action.indexOf('issue') === 0
        ? new Set((result.issued || []).filter(item => item.code || item.verificationCode).map(item => String(item[issuedKey] || ''))) : null;
      const completed = issuedIds ? batchIds.filter(id => issuedIds.has(id)) : batchIds;
      const unconfirmed = issuedIds ? batchIds.filter(id => !issuedIds.has(id)) : [];
      completedIds.push.apply(completedIds, completed);
      if (options.onOutcome) options.onOutcome(completed, 'confirmed');
      if (unconfirmed.length) {
        failures.push({ ids: unconfirmed, state: 'unknown' });
        if (options.onOutcome) options.onOutcome(unconfirmed, 'unknown');
      }
    } catch (error) {
      assertCurrent();
      failures.push({ ids: batchIds, state: 'unknown' });
      if (options.onOutcome) options.onOutcome(batchIds, 'unknown');
    }
  }
  return { results, completedIds, failures };
}

function flattenIssued(batchResult) {
  return (batchResult.results || []).reduce(function(rows, result) {
    return rows.concat(result.issued || []);
  }, []);
}

/**
 * 生成（认证码 / 恢复码）展示弹窗的数据补丁。
 * 号码只在生成时展示一次，弹窗必须同时带上号码种类，
 * 标题、导出列名和导出文件名都按种类区分，避免恢复码被当成认证码。
 */
function issuedCodesDialogData(kind, rows, extra) {
  return Object.assign({
    authIssuedCodes: rows,
    authIssuedCodeKind: kind === 'recovery' ? 'recovery' : 'verification'
  }, extra || {}, { showAuthCodeDialog: rows.length > 0 });
}

function issuedCodeTexts(kind) {
  const isRecovery = kind === 'recovery';
  return {
    codeLabel: isRecovery ? localeCopy.credentialExportColumnRecoveryCode : localeCopy.credentialExportColumnVerificationCode,
    fileName: isRecovery ? localeCopy.credentialExportFileRecovery : localeCopy.credentialExportFileVerification,
    sheetName: isRecovery ? localeCopy.credentialExportSheetRecovery : localeCopy.credentialExportSheetVerification,
    emptyText: isRecovery ? localeCopy.credentialExportEmptyRecovery : localeCopy.credentialExportEmptyVerification
  };
}

function mapPolicy(policy) {
  const source = policy || {};
  const starts = splitPolicyDateTime(source.claim_starts_at || source.claimStartsAt);
  const ends = splitPolicyDateTime(source.claim_ends_at || source.claimEndsAt);
  return {
    initialClaimEnabled: Boolean(source.initial_claim_enabled !== undefined
      ? source.initial_claim_enabled : source.initialClaimEnabled),
    allowRecoveryCode: Boolean(source.allow_recovery_code !== undefined
      ? source.allow_recovery_code : source.allowRecoveryCode),
    allowPassphrase: Boolean(source.allow_passphrase !== undefined
      ? source.allow_passphrase : source.allowPassphrase),
    claimStartsDate: starts.date,
    claimStartsTime: starts.time,
    claimEndsDate: ends.date,
    claimEndsTime: ends.time
  };
}

function freezeCredentialTargets(rows) {
  return Object.freeze((rows || []).map(function(row) {
    const auth = row && row.auth || {};
    return Object.freeze({
      hrId: String(row && row.id || ''),
      personId: String(row && row.personId || ''),
      accountId: String(row && row.accountId || ''),
      organizationId: String(row && row.organizationId || ''),
      name: String(row && row.name || localeCopy.copy_b04a71edad),
      pendingClaimId: String(auth.pendingClaimId || ''),
      hasActiveClaimCode: Boolean(auth.hasActiveClaimCode),
      hasActiveInvite: Boolean(auth.hasActiveInvite)
    });
  }));
}

function cancelMemberKeyboardWait() {
  if (!this._memberKeyboardWait) return;
  clearTimeout(this._memberKeyboardWait.timer);
  this._memberKeyboardWait = null;
}

function leaveMemberPassphrase() {
  cancelMemberKeyboardWait.call(this);
  this._memberPassphraseNotice = null;
}

module.exports = Behavior({
  behaviors: [require('../../../../../utils/operationEvents').use('approveAuthRecovery clearAuthPolicyDate closeAuthCodeDialog closeAuthMemberConfirm closeAuthRecoveryDialog confirmAuthMemberAction exportAuthIssuedCodes issueHrMemberRecoveryCode issueHrMemberVerificationCode onAuthPolicySwitch onAuthPolicyValue onHrMemberCardTap openAuthRecoveryDialog requestAuthAccountFreeze requestHrWechatUnbind requestMemberDeviceRevoke requestMemberPassphraseClear retryAuthPolicy retryDetailHrSecurity revokeHrMemberRecoveryCode revokeHrMemberVerificationCode saveAuthPolicy saveDetailMemberPassphrase toggleAuthBatchOutcome toggleDetailPassphraseForm')],
  lifetimes: { detached: leaveMemberPassphrase },
  pageLifetimes: {
    hide() {
      leaveMemberPassphrase.call(this);
      if (this.data.memberPassphraseNoticeVisible) this.setData({ memberPassphraseNoticeVisible: false });
    }
  },
  data: {
    authPersonnelTabs: [],
    activeAuthPersonnelTab: '',
    authPersonnelLoading: false,
    authPersonnelLoaded: {},
    authActionLoadingKey: '',
    authSearch: '',
    authScopeOrganizationId: '',
    authScopeOrganizationName: '',
    authScopeOptions: [],
    authPendingClaims: [],
    authEligiblePeople: [],
    authRecoveryRequests: [],
    authAccounts: [],
    authPendingClaimTotal: 0,
    authEligiblePeopleTotal: 0,
    authRecoveryRequestTotal: 0,
    authAccountTotal: 0,
    selectedAuthClaimIds: [],
    selectedAuthEligiblePersonIds: [],
    selectedAuthAccountIds: [],
    selectedHrMemberIds: [],
    hrMemberSelectionCount: 0,
    hrFilteredSelectableCount: 0,
    hrCanSelectAll: false,
    hrCanInvertSelection: false,
    hrCanClearSelection: false,
    hrCanIssueVerification: false,
    hrCanRevokeVerification: false,
    hrCanIssueRecovery: false,
    hrCanRevokeRecovery: false,
    authPolicy: null,
    authPolicyLoading: false,
    authPolicyLoadFailed: false,
    authBatchOutcome: null,
    authOutcomeCopy: { title: localeCopy.batchResultTitle, help: localeCopy.batchUnconfirmedHelp },
      authIssuedCodes: [],
      authIssuedCodeKind: 'verification',
      showAuthCodeDialog: false,
    showAuthRecoveryDialog: false,
    pendingAuthRecovery: null,
    authMemberConfirmVisible: false,
    authMemberConfirmAction: '',
    authMemberConfirmTitle: '',
    authMemberConfirmMessage: '',
    authMemberConfirmPersonId: '',
    authMemberConfirmHrId: '',
    authMemberConfirmName: '',
    authMemberConfirmFrozen: false,
    authMemberConfirmDeviceRowKey: '',
    authMemberConfirmActionLabel: '',
    detailHrSecurity: null,
    detailHrSecurityFailed: false,
    detailSecurityFailureText: localeCopy.copy_e58fa637eb,
    detailSecurityRetryText: authorizationCopy.retry,
    detailResetPassphraseText: authorizationCopy.capabilityNames['auth.accounts.resetPassphrase'],
    saveMemberProfileText: governanceCopy.saveMemberProfile,
    memberPassphraseNoticeVisible: false,
    memberPassphraseSession: 0,
    detailPassphraseError: '',
    detailHrPassphraseInput: '',
    showDetailPassphraseForm: false
  },

  methods: {
    beginAuthBatchOperation(key) {
      this._authBatchRequest = orgSession.beginRequest(this, 'authBatchOutcome');
      this.setData({ authActionLoadingKey: key, authBatchOutcome: null });
      return this._authBatchRequest;
    },
    runBatchedAuthAction(options) {
      const request = this._authBatchRequest || orgSession.beginRequest(this, 'authBatchOutcome');
      const candidates = (this._hrProfileRawRows || []).concat(this._authPendingClaimsRaw || [], this._authEligiblePeopleRaw || [], this._authAccountsRaw || []);
      const names = new Map();
      candidates.forEach(row => {
        [row.id, row.hrId, row.personId, row.accountId, row.claimId, row.auth && row.auth.pendingClaimId].filter(Boolean).forEach(id => names.set(String(id), row.name || localeCopy.copy_6e1cafa10a));
      });
      return runBatchedAuthAction(Object.assign({}, options, { isCurrent: () => orgSession.isRequestCurrent(this, request), onOutcome: (ids, state) => {
        if (!orgSession.isRequestCurrent(this, request) || !ids.length) return;
        const previous = this.data.authBatchOutcome || { rows: [] };
        const labels = { confirmed: localeCopy.batchCompleted, rejected: localeCopy.batchRejected, unknown: localeCopy.batchUnconfirmed };
        const rows = previous.rows.concat(ids.map(id => ({ key: options.idField + ':' + id, name: names.get(String(id)) || localeCopy.copy_6e1cafa10a, state, label: labels[state] })));
        const counts = Object.keys(labels).map(stateKey => ({ key: stateKey, label: labels[stateKey], count: rows.filter(row => row.state === stateKey).length }));
        this.setData({ authBatchOutcome: { rows, counts, expanded: previous.expanded === true, hasUnknown: rows.some(row => row.state === 'unknown') } });
      } }));
    },
    toggleAuthBatchOutcome() {
      if (this.data.authBatchOutcome) this.setData({ 'authBatchOutcome.expanded': !this.data.authBatchOutcome.expanded });
    },
    initializeAuthPersonnel() {
      const tabs = [];
      if (this.data.canManageAuthPolicy) tabs.push({ key: 'policy', label: localeCopy.copy_aef40f4a64 });
      const organizations = authContext.getOrganizations();
      const activeSession = orgSession.getSnapshot();
      const activeOrgId = activeSession.orgId || '';
      const activeOrgName = activeSession.orgName || '';
      const scopeOptions = this.data.isSuperAdmin
        ? [{ id: '', name: localeCopy.copy_d337157f74 }].concat(organizations)
        : [{ id: activeOrgId, name: activeOrgName || localeCopy.copy_2b8b8bf904 }];
      const currentTab = tabs.some((item) => item.key === this.data.activeAuthPersonnelTab)
        ? this.data.activeAuthPersonnelTab
        : (tabs[0] ? tabs[0].key : '');
      const currentScope = scopeOptions.find((item) => item.id === this.data.authScopeOrganizationId)
        || scopeOptions.find((item) => item.id === activeOrgId)
        || scopeOptions[0]
        || { id: activeOrgId, name: activeOrgName };
      this.setData({
        authPersonnelTabs: tabs,
        activeAuthPersonnelTab: currentTab,
        authScopeOptions: scopeOptions,
        authScopeOrganizationId: currentScope.id || '',
        authScopeOrganizationName: currentScope.name || '',
        authPersonnelLoaded: {}
      });
      return currentTab;
    },

    async loadHrGovernanceRows() {
      if (!this.data.canReadAuthGovernance) return new Map();
      const request = orgSession.beginRequest(this, 'hrGovernanceRows');
      const organizationId = orgSession.getSnapshot().orgId || '';
      const result = await callFunction({ name: 'listHrGovernance', data: { organizationId } });
      if (!orgSession.isRequestCurrent(this, request)) return new Map();
      if (result.status !== 'success') throw createResultError(result, feedback.readFailed);
      const selected = new Set(this.data.selectedHrMemberIds || []);
      const rows = (result.rows || []).map((item) => decorateGovernanceRow(item, selected.has(String(item.hrId || item.id || ''))));
      this._hrGovernanceRows = rows;
      this._hrGovernanceByHrId = new Map(rows.map((item) => [String(item.hrId || item.id || ''), item]));
      this._hrGovernanceRowsComplete = Array.isArray(result.rows) && !result.hasMore && this._hrGovernanceByHrId.size === rows.length
        && (!result.totals || result.totals.total === rows.length);
      return this._hrGovernanceByHrId;
    },

    mergeHrGovernanceRows(profileRows, governanceByHrId) {
      const selected = new Set(this.data.selectedHrMemberIds || []);
      return (profileRows || []).map((row) => {
        const governance = governanceByHrId && governanceByHrId.get(String(row.id || ''));
        const merged = governance ? Object.assign({}, row, governance, {
          id: row.id,
          hrId: row.id,
          name: row.name,
          studentId: row.studentId,
          membershipId: row.membershipId,
          membershipStatus: row.membershipStatus,
          joinedAt: row.joinedAt,
          leftAt: row.leftAt,
          assignments: row.assignments,
          assignmentNatures: row.assignmentNatures,
          departments: row.departments,
          identities: row.identities,
          workGroups: row.workGroups,
          assignmentCount: row.assignmentCount,
          auditStatus: row.auditStatus,
          reviewStatus: row.reviewStatus,
          isComplete: row.isComplete
        }) : row;
        const member = decorateGovernanceRow(merged, selected.has(String(row.id || '')));
        // 审核状态只取人事接口实际授予的字段，账号目录缺失时也沿用同一份结果。
        member.auditStatusText = describeProfile(row, homeCopy).statusText;
        return this.applyHrGovernancePermissions(member);
      });
    },

    applyHrGovernancePermissions(row) {
      const current = row || {};
      const enforced = this.data.authorizationEnforced;
      const operations = current.accountOperations;
      const profileOnly = operations && operations.read === false && !Object.values(operations).some(Boolean)
        && !current.personId && !current.accountId && !current.canGlobalAccountManage && !current.canVerifyIdentity && !current.canRecoverAccount;
      // 任职状态和账号操作分开授权。只有明确在职的旧目录行才沿用整页权限。
      const legacyActive = !enforced && current.membershipStatus === 'active';
      const verify = this.data.canVerifyIdentity && (legacyActive || current.canVerifyIdentity === true);
      const globalManage = this.data.canGlobalAccountManage && (legacyActive || current.canGlobalAccountManage === true);
      const recover = current.accountOperations ? current.accountOperations.manageRecoveryCode === true
        : globalManage && (!enforced || (this.data.canRecoverAccounts && current.canRecoverAccount === true));
      const unbind = current.membershipStatus !== 'left' && (current.accountOperations
        ? current.accountOperations.unbindWechat === true : globalManage);
      const authorized = Object.assign({}, current, {
        showAccountState: Boolean(current.governanceAvailable || (this.data.canReadAuthGovernance && !profileOnly)),
        canIssueVerification: Boolean(verify && current.canIssueVerification),
        canRevokeVerification: Boolean(verify && current.canRevokeVerification),
        canIssueRecovery: Boolean(recover && current.canIssueRecovery),
        canRevokeRecovery: Boolean(recover && current.canRevokeRecovery),
        canUnbindWechat: Boolean(unbind && current.canUnbindWechat),
        wechatBindingText: unbind && current.accountId
          ? current.wxBindStatus === 'bound' ? localeCopy.copy_171e9799a7
            : current.wxBindStatus === 'unbound' ? localeCopy.copy_ba9b0425fd : localeCopy.bindingStatusUnknown
          : ''
      });
      const canSelect = Boolean(row && row.membershipStatus !== 'left' && (
        authorized.canIssueVerification || authorized.canRevokeVerification
        || authorized.canIssueRecovery || authorized.canRevokeRecovery
      ));
      return Object.assign(authorized, { canSelectForAuth: canSelect });
    },

    canOperateHrAccount(action, suppliedRow) {
      const row = suppliedRow || this.data.detailHrGovernance;
      const security = this.data.detailHrSecurity;
      if (row && row.accountOperations) {
        return row.accountOperations[action] === true && (!security || !security.accountOperations || security.accountOperations[action] === true);
      }
      return this.data.canGlobalAccountManage && (action !== 'approveRecovery' || !this.data.authorizationEnforced || this.data.canRecoverAccounts);
    },

    canLoadHrAccountSecurity(row) {
      if (!row || !row.personId) return false;
      const operations = row.accountOperations;
      return operations ? ['read', 'resetPassphrase', 'revokeSession'].some(action => operations[action] === true)
        : this.data.canGlobalAccountManage;
    },

    buildHrMemberActionState(rows, selectedIds) {
      const visibleRows = Array.isArray(rows) ? rows : [];
      const selectableIds = new Set(visibleRows
        .filter((item) => item.canSelectForAuth)
        .map((item) => String(item.id || ''))
        .filter(Boolean));
      const selected = Array.from(new Set((selectedIds || this.data.selectedHrMemberIds || [])
        .map(String)
        .filter((id) => selectableIds.has(id))));
      const selectedSet = new Set(selected);
      const selectedRows = visibleRows.filter((item) => selectedSet.has(String(item.id || '')));
      return {
        selectedHrMemberIds: selected,
        hrMemberSelectionCount: selected.length,
        hrFilteredSelectableCount: selectableIds.size,
        hrCanSelectAll: selectableIds.size > 0 && selected.length < selectableIds.size,
        hrCanInvertSelection: selectableIds.size > 0,
        hrCanClearSelection: selected.length > 0,
        hrCanIssueVerification: selectedRows.some((item) => item.canIssueVerification),
        hrCanRevokeVerification: selectedRows.some((item) => item.canRevokeVerification),
        hrCanIssueRecovery: selectedRows.some((item) => item.canIssueRecovery),
        hrCanRevokeRecovery: selectedRows.some((item) => item.canRevokeRecovery)
      };
    },

    getHrGovernanceRow(hrId) {
      const target = String(hrId || this.data.detailHrId || '');
      if (!target) return null;
      return (this._hrProfileRawRows || []).find((item) => String(item.id || '') === target) || null;
    },

    onHrMemberCardTap(e) {
      if (this.data.canVerifyIdentity || this.data.canGlobalAccountManage) {
        this.toggleHrMemberSelection(e);
      } else {
        this.openHrPersonDetail(e);
      }
    },

    toggleHrMemberSelection(e) {
      const hrId = String(e.currentTarget.dataset.hrId || '');
      if (!hrId) return;
      const row = this.getHrGovernanceRow(hrId);
      if (!row || !row.canSelectForAuth) return;
      const selected = new Set(this.data.selectedHrMemberIds || []);
      if (selected.has(hrId)) selected.delete(hrId); else selected.add(hrId);
      this.refreshHrMemberSelection(Array.from(selected));
    },

    selectAllFilteredHrMembers() {
      const ids = (this._hrProfileFilteredRows || [])
        .filter((item) => item.canSelectForAuth)
        .map((item) => String(item.id || ''))
        .filter(Boolean);
      this.refreshHrMemberSelection(ids);
    },

    invertFilteredHrMembers() {
      const selected = new Set(this.data.selectedHrMemberIds || []);
      const ids = (this._hrProfileFilteredRows || [])
        .filter((item) => item.canSelectForAuth)
        .map((item) => String(item.id || ''))
        .filter(Boolean)
        .filter((id) => !selected.has(id));
      this.refreshHrMemberSelection(ids);
    },

    clearHrMemberSelection() {
      this.refreshHrMemberSelection([]);
    },

    refreshHrMemberSelection(selectedIds) {
      // 全选和反选覆盖完整筛选结果，尚未显示的成员在追加时读取最新状态。
      const updates = this.syncHrProfileSelection(this._hrProfileFilteredRows || [], selectedIds);
      const selected = new Set(updates.selectedHrMemberIds);
      (this.data.hrProfileRows || []).forEach((row, index) => {
        const checked = selected.has(String(row.id || ''));
        if (checked !== !!row.selected) updates['hrProfileRows[' + index + '].selected'] = checked;
      });
      this.setData(updates);
    },

    getSelectedHrGovernanceRows() {
      const selected = new Set(this.data.selectedHrMemberIds || []);
      return (this._hrProfileFilteredRows || []).filter((item) => selected.has(String(item.id || '')));
    },

    patchHrGovernance(personId, patch, rowPatch) {
      this.patchHrGovernanceBatch([{ personId, patch, rowPatch }]);
    },

    patchHrGovernanceBatch(entries, detailUpdates) {
      const patchByPerson = new Map();
      (entries || []).forEach((entry) => {
        const personId = String(entry && entry.personId || '');
        if (!personId) return;
        const previous = patchByPerson.get(personId) || { patch: {}, rowPatch: {} };
        patchByPerson.set(personId, {
          patch: Object.assign({}, previous.patch, entry.patch || {}),
          rowPatch: Object.assign({}, previous.rowPatch, entry.rowPatch || {})
        });
      });
      if (!patchByPerson.size) return;
      const apply = (row) => {
        const target = patchByPerson.get(String(row.personId || ''));
        if (!target) return row;
        return this.applyHrGovernancePermissions(decorateGovernanceRow(Object.assign({}, row, target.rowPatch, {
          auth: Object.assign({}, row.auth || {}, target.patch)
        }), row.selected));
      };
      const changedRows = new Map();
      let statusChanged = false;
      this._hrProfileRawRows = (this._hrProfileRawRows || []).map(row => {
        const updated = apply(row);
        if (updated !== row) {
          changedRows.set(row.id, updated);
          if (row.accountState !== updated.accountState || row.wxBindStatus !== updated.wxBindStatus) statusChanged = true;
        }
        return updated;
      });
      const updates = Object.assign(this.buildHrGovernanceListUpdates(changedRows, statusChanged), detailUpdates);
      const detail = this.data.detailHrGovernance;
      const change = detail && patchByPerson.get(String(detail.personId || ''));
      if (change) {
        updates.detailHrGovernance = apply(detail);
        updates.detailHrGovernance.selected = updates.selectedHrMemberIds.includes(String(detail.id || ''));
        const security = this.data.detailHrSecurity;
        if (change.patch.activeSessionCount === 0 && security && security.personId === detail.personId) {
          updates['detailHrSecurity.sessions'] = [];
          updates['detailHrSecurity.devices'] = [];
          if (change.rowPatch.wxBindStatus) updates['detailHrSecurity.bindingStatus'] = change.rowPatch.wxBindStatus;
        }
      }
      this.setData(updates);
    },

    async issueHrMemberVerificationCode(e) {
      const hrId = String(e.currentTarget.dataset.hrId || '');
      const row = (this._hrProfileRawRows || []).find((item) => String(item.id || '') === hrId);
      if (this.data.authActionLoadingKey) return;
      if (!row || !row.personId) return showActionIssue('changed');
      this.setData({ authActionLoadingKey: 'member-verify-' + hrId });
      try {
        let issued;
        if (row.auth && row.auth.pendingClaimId) {
          const result = await callFunction({ name: 'admin/auth/claims', data: {
            action: 'issue_code', claimId: row.auth.pendingClaimId,
            expiresInHours: this.data.verificationCodeHours
          } });
          if (result.status !== 'success' || !result.verificationCode) throw createResultError(result);
          issued = { key: row.auth.pendingClaimId, personName: row.name, studentId: row.studentId, code: result.verificationCode };
          this.patchHrGovernance(row.personId, { hasActiveClaimCode: true });
        } else {
          const result = await callFunction({ name: 'admin/auth/claims', data: {
            action: 'issue_invites', personIds: [row.personId],
            organizationId: row.organizationId || orgSession.getSnapshot().orgId || '',
            expiresInHours: this.data.verificationCodeHours
          } });
          const item = result.status === 'success' && result.issued && result.issued[0];
          if (!item || !item.code) throw createResultError(result);
          issued = { key: item.inviteId || row.personId, personName: row.name, studentId: row.studentId, code: item.code };
          this.patchHrGovernance(row.personId, { hasActiveInvite: true });
        }
        this.setData(issuedCodesDialogData('verification', [issued]));
      } catch (error) {
        showShortToast(getErrorText(error, localeCopy.copy_9662ceba48));
      } finally {
        this.setData({ authActionLoadingKey: '' });
      }
    },

    async issueSelectedHrVerificationCodes() {
      const rows = this.getSelectedHrGovernanceRows().filter((item) => item.canIssueVerification);
      if (this.data.authActionLoadingKey) return;
      if (!rows.length) return showActionIssue('changed');
      const claimRows = rows.filter((item) => item.auth && item.auth.pendingClaimId);
      const inviteRows = rows.filter((item) => item.personId && item.auth && !item.auth.pendingClaimId && !item.auth.hasBindingHistory);
      if (!claimRows.length && !inviteRows.length) return showShortToast(localeCopy.copy_0bc2266433);
      const batchRequest = this.beginAuthBatchOperation('member-verify-batch');
      try {
        const issued = [];
        const patches = [];
        if (claimRows.length) {
          const names = new Map(claimRows.map((item) => [item.auth.pendingClaimId, item]));
          const result = await this.runBatchedAuthAction({
            name: 'admin/auth/claims', action: 'issue_codes', idField: 'claimIds',
            ids: claimRows.map((item) => item.auth.pendingClaimId), batchSize: 50,
            failureMessage: localeCopy.copy_d7ceb7b422,
            extraData: { expiresInHours: this.data.verificationCodeHours }
          });
          flattenIssued(result).forEach((item) => {
            const row = names.get(item.claimId);
            if (row) {
              issued.push({ key: item.claimId, personName: row.name, studentId: row.studentId, code: item.verificationCode });
              patches.push({ personId: row.personId, patch: { hasActiveClaimCode: true } });
            }
          });
        }
        if (inviteRows.length) {
          const result = await this.runBatchedAuthAction({
            name: 'admin/auth/claims', action: 'issue_invites', idField: 'personIds',
            ids: inviteRows.map((item) => item.personId), batchSize: 100,
            failureMessage: localeCopy.copy_d7ceb7b422,
            extraData: {
              organizationId: orgSession.getSnapshot().orgId || '',
              expiresInHours: this.data.verificationCodeHours
            }
          });
          const rowsByPerson = new Map(inviteRows.map((item) => [String(item.personId), item]));
          flattenIssued(result).forEach((item) => {
            const row = rowsByPerson.get(String(item.personId));
            if (row) {
              issued.push({ key: item.inviteId || item.personId, personName: row.name, studentId: row.studentId, code: item.code });
              patches.push({ personId: row.personId, patch: { hasActiveInvite: true } });
            }
          });
        }
        if (!issued.length) return showActionIssue('unknown');
        this.patchHrGovernanceBatch(patches);
        this.setData(issuedCodesDialogData('verification', issued, { selectedHrMemberIds: [] }));
        this.refreshHrMemberSelection();
      } catch (error) {
        showShortToast(getErrorText(error, localeCopy.copy_9662ceba48));
      } finally {
        if (orgSession.isRequestCurrent(this, batchRequest)) this.setData({ authActionLoadingKey: '' });
      }
    },

    _openCredentialRevokeConfirm(kind, rows, isBatch) {
      const isVerification = kind === 'verification';
      if ((isVerification && !this.data.canVerifyIdentity)
        || (!isVerification && !(isBatch ? this.data.canGlobalAccountManage : this.canOperateHrAccount('manageRecoveryCode')))) return showActionIssue('forbidden');
      const targets = freezeCredentialTargets(rows);
      if (this.data.authActionLoadingKey) return;
      if (!targets.length) return showActionIssue('changed');
      this._openMemberAccountDialog({
        authMemberConfirmVisible: true,
        authMemberConfirmAction: isVerification ? 'verification-code-revoke' : 'recovery-code-revoke',
        authMemberConfirmActionLabel: localeCopy.credentialRevokeAction,
        authMemberConfirmTitle: isVerification
          ? (isBatch ? localeCopy.verificationRevokeBatchTitle : localeCopy.verificationRevokeTitle)
          : (isBatch ? localeCopy.recoveryRevokeBatchTitle : localeCopy.recoveryRevokeTitle),
        authMemberConfirmMessage: isVerification
          ? localeCopy.verificationRevokeMessage
          : localeCopy.recoveryRevokeMessage,
        authMemberConfirmPersonId: '',
        authMemberConfirmHrId: '',
        authMemberConfirmName: isBatch
          ? localeCopy.selectedCredentialMembers(targets.length)
          : targets[0].name,
        authMemberConfirmFrozen: false,
        authMemberConfirmDeviceRowKey: ''
      }, { targets, isBatch: Boolean(isBatch) });
    },

    revokeHrMemberVerificationCode(e) {
      if (!this.data.canVerifyIdentity) return showActionIssue('forbidden');
      const hrId = String(e.currentTarget.dataset.hrId || '');
      const row = (this._hrProfileRawRows || []).find((item) => String(item.id || '') === hrId);
      if (this.data.authActionLoadingKey) return;
      if (!row || !row.personId || !row.canRevokeVerification) return showActionIssue('changed');
      this._openCredentialRevokeConfirm('verification', [row], false);
    },

    async _revokeHrVerificationTargets(targets, isBatch) {
      if (!this.data.canVerifyIdentity) return showActionIssue('forbidden');
      if (this.data.authActionLoadingKey) return;
      if (!targets || !targets.length) return showActionIssue('changed');
      const loadingKey = isBatch ? 'member-verify-revoke-batch' : 'member-verify-revoke-' + targets[0].hrId;
      const batchRequest = this.beginAuthBatchOperation(loadingKey);
      try {
        if (!isBatch) {
          const target = targets[0];
          const isClaimCode = Boolean(target.pendingClaimId && target.hasActiveClaimCode);
          const result = await callFunction({ name: 'admin/auth/claims', data: isClaimCode ? {
            action: 'revoke_codes', claimIds: [target.pendingClaimId]
          } : {
            action: 'revoke_invites', personIds: [target.personId], organizationId: target.organizationId || orgSession.getSnapshot().orgId || ''
          } });
          if (!orgSession.isRequestCurrent(this, batchRequest)) return;
          if (result.status !== 'success') throw createResultError(result);
          this.patchHrGovernance(target.personId, isClaimCode
            ? { hasActiveClaimCode: false }
            : { hasActiveInvite: false });
          showShortToast(localeCopy.copy_8832186f8b, 'success');
          return;
        }
        const claimRows = targets.filter((item) => item.pendingClaimId && item.hasActiveClaimCode);
        const inviteRows = targets.filter((item) => item.personId && item.hasActiveInvite);
        const results = [];
        const patches = [];
        if (claimRows.length) {
          const result = await this.runBatchedAuthAction({
            name: 'admin/auth/claims', action: 'revoke_codes', idField: 'claimIds',
            ids: claimRows.map((item) => item.pendingClaimId), batchSize: 50,
            failureMessage: localeCopy.copy_e9798c95c0
          });
          results.push(result);
          const byClaim = new Map(claimRows.map((item) => [String(item.pendingClaimId), item]));
          result.completedIds.forEach((claimId) => {
            const target = byClaim.get(String(claimId));
            if (target) patches.push({ personId: target.personId, patch: { hasActiveClaimCode: false } });
          });
        }
        if (inviteRows.length) {
          const result = await this.runBatchedAuthAction({
            name: 'admin/auth/claims', action: 'revoke_invites', idField: 'personIds',
            ids: inviteRows.map((item) => item.personId), batchSize: 100,
            failureMessage: localeCopy.copy_e9798c95c0,
            extraData: { organizationId: orgSession.getSnapshot().orgId || '' }
          });
          results.push(result);
          const byPerson = new Map(inviteRows.map((item) => [String(item.personId), item]));
          result.completedIds.forEach((personId) => {
            const target = byPerson.get(String(personId));
            if (target) patches.push({ personId: target.personId, patch: { hasActiveInvite: false } });
          });
        }
        this.patchHrGovernanceBatch(patches);
        const failureCount = results.reduce((sum, result) => sum + result.failures.length, 0);
        this.clearHrMemberSelection();
        showShortToast(failureCount ? localeCopy.copy_e9798c95c0 : localeCopy.copy_8832186f8b, failureCount ? 'none' : 'success');
      } catch (error) {
        showShortToast(getErrorText(error, localeCopy.copy_8351ecc192));
      } finally {
        if (orgSession.isRequestCurrent(this, batchRequest)) this.setData({ authActionLoadingKey: '' });
      }
    },

    revokeSelectedHrVerificationCodes() {
      if (!this.data.canVerifyIdentity) return showActionIssue('forbidden');
      const rows = this.getSelectedHrGovernanceRows().filter((item) => item.canRevokeVerification);
      if (!rows.length || this.data.authActionLoadingKey) return showShortToast(localeCopy.copy_f250d102a5);
      this._openCredentialRevokeConfirm('verification', rows, true);
    },

    async issueHrMemberRecoveryCode(e) {
      const hrId = String(e.currentTarget.dataset.hrId || '');
      const row = (this._hrProfileRawRows || []).find((item) => String(item.id || '') === hrId);
      if (this.data.authActionLoadingKey) return;
      if (!row || !this.canOperateHrAccount('manageRecoveryCode', row) || !row.accountId) return showActionIssue('changed');
      this.setData({ authActionLoadingKey: 'member-recovery-' + hrId });
      try {
        const result = await callFunction({ name: 'admin/auth/recoveries', data: {
          action: 'issue_codes', accountIds: [row.accountId], organizationId: row.organizationId || orgSession.getSnapshot().orgId || ''
        } });
        const item = result.status === 'success' && result.issued && result.issued[0];
        if (!item || !item.code) throw createResultError(result);
        this.patchHrGovernance(row.personId, { hasRecoveryCode: true });
        this.setData(issuedCodesDialogData('recovery', [{
          key: row.accountId, personName: row.name, studentId: item.studentId || row.studentId, code: item.code
        }]));
      } catch (error) {
        showShortToast(getErrorText(error, localeCopy.copy_9662ceba48));
      } finally {
        this.setData({ authActionLoadingKey: '' });
      }
    },

    async changeSelectedHrRecoveryCodes(revoke) {
      if (!this.data.canGlobalAccountManage) return showActionIssue('forbidden');
      if (revoke) return this.revokeSelectedHrRecoveryCodes();
      const rows = this.getSelectedHrGovernanceRows().filter((item) => (
        item.canIssueRecovery
      ));
      if (!rows.length || this.data.authActionLoadingKey) return showShortToast(localeCopy.copy_3947b0ede8);
      const batchRequest = this.beginAuthBatchOperation('member-recovery-batch');
      try {
        const result = await this.runBatchedAuthAction({
          name: 'admin/auth/recoveries', action: 'issue_codes', idField: 'accountIds',
          ids: rows.map((item) => item.accountId), batchSize: 100,
          failureMessage: localeCopy.copy_e5392c8b50,
          extraData: { organizationId: orgSession.getSnapshot().orgId || '' }
        });
        const byAccount = new Map(rows.map((item) => [String(item.accountId), item]));
        const patches = [];
        const issued = flattenIssued(result).map((item) => {
          const row = byAccount.get(String(item.accountId));
          if (row) patches.push({ personId: row.personId, patch: { hasRecoveryCode: true } });
          return {
            key: item.accountId,
            personName: item.name || row && row.name || localeCopy.copy_6e1cafa10a,
            studentId: item.studentId || row && row.studentId || '',
            code: item.code
          };
        });
        if (!issued.length) return showActionIssue('unknown');
        this.setData(issuedCodesDialogData('recovery', issued));
        this.patchHrGovernanceBatch(patches);
        this.clearHrMemberSelection();
      } catch (error) {
        showShortToast(getErrorText(error, localeCopy.copy_9662ceba48));
      } finally {
        if (orgSession.isRequestCurrent(this, batchRequest)) this.setData({ authActionLoadingKey: '' });
      }
    },

    issueSelectedHrRecoveryCodes() {
      return this.changeSelectedHrRecoveryCodes(false);
    },

    revokeSelectedHrRecoveryCodes() {
      if (!this.data.canGlobalAccountManage) return showActionIssue('forbidden');
      const rows = this.getSelectedHrGovernanceRows().filter((item) => item.canRevokeRecovery);
      if (!rows.length || this.data.authActionLoadingKey) return showShortToast(localeCopy.copy_3947b0ede8);
      this._openCredentialRevokeConfirm('recovery', rows, true);
    },

    revokeHrMemberRecoveryCode(e) {
      if (!this.canOperateHrAccount('manageRecoveryCode')) return showActionIssue('forbidden');
      const hrId = String(e.currentTarget.dataset.hrId || '');
      const row = (this._hrProfileRawRows || []).find((item) => String(item.id || '') === hrId);
      if (this.data.authActionLoadingKey) return;
      if (!row || !row.accountId || !row.canRevokeRecovery) return showActionIssue('changed');
      this._openCredentialRevokeConfirm('recovery', [row], false);
    },

    async _revokeHrRecoveryTargets(targets, isBatch) {
      if (!(isBatch ? this.data.canGlobalAccountManage : this.canOperateHrAccount('manageRecoveryCode'))
        || !targets || !targets.length) return showActionIssue('changed');
      if (this.data.authActionLoadingKey) return;
      const loadingKey = isBatch ? 'member-recovery-revoke' : 'member-recovery-revoke-' + targets[0].hrId;
      const batchRequest = this.beginAuthBatchOperation(loadingKey);
      try {
        if (!isBatch) {
          const target = targets[0];
          const result = await callFunction({ name: 'admin/auth/recoveries', data: {
            action: 'revoke_codes',
            accountIds: [target.accountId],
            organizationId: target.organizationId || orgSession.getSnapshot().orgId || ''
          } });
          if (!orgSession.isRequestCurrent(this, batchRequest)) return;
          if (result.status !== 'success') throw createResultError(result);
          this.patchHrGovernance(target.personId, { hasRecoveryCode: false });
          showShortToast(localeCopy.copy_42e9898395, 'success');
          return;
        }
        const result = await this.runBatchedAuthAction({
          name: 'admin/auth/recoveries', action: 'revoke_codes', idField: 'accountIds',
          ids: targets.map((item) => item.accountId), batchSize: 100,
          failureMessage: localeCopy.copy_5254a703ec,
          extraData: { organizationId: orgSession.getSnapshot().orgId || '' }
        });
        const byAccount = new Map(targets.map((item) => [String(item.accountId), item]));
        const patches = [];
        result.completedIds.forEach((id) => {
          const target = byAccount.get(String(id));
          if (target) patches.push({ personId: target.personId, patch: { hasRecoveryCode: false } });
        });
        this.patchHrGovernanceBatch(patches);
        this.clearHrMemberSelection();
        showShortToast(result.failures.length ? localeCopy.copy_5254a703ec : localeCopy.copy_42e9898395, result.failures.length ? 'none' : 'success');
      } catch (error) {
        showShortToast(getErrorText(error, localeCopy.copy_8351ecc192));
      } finally {
        if (orgSession.isRequestCurrent(this, batchRequest)) this.setData({ authActionLoadingKey: '' });
      }
    },

    switchAuthPersonnelTab(e) {
      const key = String(e.currentTarget.dataset.key || '');
      if (!key || key === this.data.activeAuthPersonnelTab) return;
      this.setData({ activeAuthPersonnelTab: key, authSearch: '' });
      this.loadAuthPersonnel();
    },

    onAuthScopeChange(e) {
      const option = this.data.authScopeOptions[Number(e.detail.value || 0)];
      if (!option || option.id === this.data.authScopeOrganizationId) return;
      this._authPendingClaimsRaw = [];
      this._authEligiblePeopleRaw = [];
      this._authRecoveryRequestsRaw = [];
      this._authAccountsRaw = [];
      this.setData({
        authScopeOrganizationId: option.id || '',
        authScopeOrganizationName: option.name || '',
        authPersonnelLoaded: {},
        authSearch: '',
        authPendingClaimTotal: 0,
        authEligiblePeopleTotal: 0,
        authRecoveryRequestTotal: 0,
        authAccountTotal: 0,
        selectedAuthClaimIds: [],
        selectedAuthEligiblePersonIds: [],
        selectedAuthAccountIds: []
      });
      this.loadAuthPersonnel(true);
    },

    onAuthSearchInput(e) {
      const authSearch = String(e.detail.value || '').trim();
      this.setData({ authSearch });
      this.applyAuthPersonnelFilter(authSearch);
    },

    clearAuthSearch() {
      this.setData({ authSearch: '' });
      this.applyAuthPersonnelFilter('');
    },

    applyAuthPersonnelFilter(keyword) {
      const selectedClaims = new Set(this.data.selectedAuthClaimIds || []);
      const selectedEligible = new Set(this.data.selectedAuthEligiblePersonIds || []);
      const selectedAccounts = new Set(this.data.selectedAuthAccountIds || []);
      this.setData({
        authPendingClaims: (this._authPendingClaimsRaw || []).filter((item) => matchesKeyword(item, keyword))
          .map((item) => Object.assign({}, item, { selected: selectedClaims.has(item.id) })),
        authEligiblePeople: (this._authEligiblePeopleRaw || []).filter((item) => matchesKeyword(item, keyword))
          .map((item) => Object.assign({}, item, { selected: selectedEligible.has(item.personId) })),
        authRecoveryRequests: (this._authRecoveryRequestsRaw || []).filter((item) => matchesKeyword(item, keyword)),
        authAccounts: (this._authAccountsRaw || []).filter((item) => matchesKeyword(item, keyword))
          .map((item) => Object.assign({}, item, { selected: selectedAccounts.has(item.accountId) }))
      });
    },

    async loadAuthPersonnel(force, tabOverride) {
      const tab = tabOverride || this.data.activeAuthPersonnelTab;
      if (!tab || this.data.authPersonnelLoading) return;
      if (!force && this.data.authPersonnelLoaded[tab]) {
        this.applyAuthPersonnelFilter(this.data.authSearch);
        return;
      }
      const request = orgSession.beginRequest(this, 'authPersonnel-' + tab);
      this.setData({ authPersonnelLoading: true });
      try {
        if (tab === 'onboarding') await this.loadAuthOnboarding();
        if (tab === 'accounts') await this.loadAuthAccounts();
        if (tab === 'policy') await this.loadAuthPolicy();
        if (!orgSession.isRequestCurrent(this, request)) return;
        this.setData({
          authPersonnelLoaded: Object.assign({}, this.data.authPersonnelLoaded, { [tab]: true })
        });
        this.applyAuthPersonnelFilter(this.data.authSearch);
      } catch (error) {
        if (!orgSession.isRequestCurrent(this, request)) return;
        showShortToast(getErrorText(error, localeCopy.copy_e58fa637eb));
      } finally {
        if (orgSession.isRequestCurrent(this, request)) this.setData({ authPersonnelLoading: false });
      }
    },

    async loadAuthOnboarding() {
      const organizationId = this.data.authScopeOrganizationId;
      const governanceResult = await callFunction({ name: 'listHrGovernance', data: { organizationId } });
      const results = await Promise.all([
        callFunction({ name: 'admin/auth/claims', data: {
          action: 'list', limit: DIRECTORY_LIMIT, organizationId
        } })
      ]);
      if (results[0].status !== 'success' || governanceResult.status !== 'success') {
        throw createResultError(results[0], localeCopy.copy_e58fa637eb);
      }
      this._authPendingClaimsRaw = (results[0].list || []).map(decorateClaim);
      this._authEligiblePeopleRaw = uniquePeople((governanceResult.rows || [])
        .filter((item) => item.auth && !item.auth.hasBindingHistory)
        .map((item) => Object.assign({}, item, {
          hasActiveInvite: Boolean(item.auth.hasActiveInvite),
          selected: false
        })));
      this.setData({
        authPendingClaimTotal: this._authPendingClaimsRaw.length,
        authEligiblePeopleTotal: this._authEligiblePeopleRaw.length,
        selectedAuthClaimIds: [],
        selectedAuthEligiblePersonIds: []
      });
    },

    async loadAuthAccounts() {
      const organizationId = this.data.authScopeOrganizationId;
      const governanceResult = await callFunction({ name: 'listHrGovernance', data: { organizationId } });
      const results = await Promise.all([
        callFunction({ name: 'admin/auth/recoveries', data: {
          action: 'list', limit: DIRECTORY_LIMIT, organizationId
        } }),
        callFunction({ name: 'admin/auth/accounts', data: {
          action: 'list', limit: DIRECTORY_LIMIT, organizationId
        } })
      ]);
      if (results[0].status !== 'success' || results[1].status !== 'success' || governanceResult.status !== 'success') {
        throw createResultError(results.find(result => result.status !== 'success'), localeCopy.copy_e58fa637eb);
      }
      this._authRecoveryRequestsRaw = (results[0].list || []).map(decorateClaim);
      const legacyByPerson = new Map((results[1].list || []).map((item) => [String(item.personId || ''), item]));
      this._authAccountsRaw = (governanceResult.rows || []).filter((item) => item.accountId).map((item) => {
        const legacy = legacyByPerson.get(String(item.personId || '')) || {};
        const auth = item.auth || {};
        return decorateAccount(Object.assign({}, legacy, item, {
          accountId: item.accountId || legacy.accountId,
          accountStatus: auth.status || legacy.accountStatus,
          hasRecoveryCode: Boolean(auth.hasRecoveryCode),
          activeSessionCount: Number(auth.activeSessionCount || legacy.activeSessionCount || 0),
          hasPendingClaim: Boolean(auth.hasPendingClaim || legacy.hasPendingClaim),
          hasActiveInvite: Boolean(auth.hasActiveInvite || legacy.hasActiveInvite)
        }));
      });
      this.setData({
        authRecoveryRequestTotal: this._authRecoveryRequestsRaw.length,
        authAccountTotal: this._authAccountsRaw.length,
        selectedAuthAccountIds: []
      });
    },

    async loadAuthPolicy() {
      if (this.data.authPolicyLoading) return;
      const request = orgSession.beginRequest(this, 'authPolicyLoad');
      this.setData({ authPolicyLoading: true, authPolicyLoadFailed: false });
      try {
        const result = await callFunction({ name: 'admin/auth/policy', data: { action: 'get' } });
        if (!orgSession.isRequestCurrent(this, request)) return;
        if (result.status !== 'success') throw createResultError(result, localeCopy.copy_e58fa637eb);
        this.setData({ authPolicy: mapPolicy(result.policy), authPolicyLoadFailed: false });
      } catch (error) {
        if (!orgSession.isRequestCurrent(this, request)) return;
        this.setData({ authPolicyLoadFailed: true });
        throw error;
      } finally {
        if (orgSession.isRequestCurrent(this, request)) this.setData({ authPolicyLoading: false });
      }
    },

    retryAuthPolicy() {
      this.loadAuthPolicy().catch(() => {
        showShortToast(localeCopy.copy_439c4fcf37);
      });
    },

    toggleAuthClaimSelection(e) {
      const id = String(e.currentTarget.dataset.id || '');
      const selected = new Set(this.data.selectedAuthClaimIds || []);
      if (selected.has(id)) selected.delete(id); else selected.add(id);
      this.setData({ selectedAuthClaimIds: Array.from(selected) });
      this.applyAuthPersonnelFilter(this.data.authSearch);
    },

    toggleAuthEligibleSelection(e) {
      const id = String(e.currentTarget.dataset.id || '');
      const selected = new Set(this.data.selectedAuthEligiblePersonIds || []);
      if (selected.has(id)) selected.delete(id); else selected.add(id);
      this.setData({ selectedAuthEligiblePersonIds: Array.from(selected) });
      this.applyAuthPersonnelFilter(this.data.authSearch);
    },

    toggleAuthAccountSelection(e) {
      const id = String(e.currentTarget.dataset.id || '');
      const selected = new Set(this.data.selectedAuthAccountIds || []);
      if (selected.has(id)) selected.delete(id); else selected.add(id);
      this.setData({ selectedAuthAccountIds: Array.from(selected) });
      this.applyAuthPersonnelFilter(this.data.authSearch);
    },

    selectAllVisibleAuthClaims() {
      this.setData({ selectedAuthClaimIds: this.data.authPendingClaims.map((item) => item.id) });
      this.applyAuthPersonnelFilter(this.data.authSearch);
    },

    selectAllVisibleAuthEligible() {
      this.setData({ selectedAuthEligiblePersonIds: this.data.authEligiblePeople.map((item) => item.personId) });
      this.applyAuthPersonnelFilter(this.data.authSearch);
    },

    selectAllVisibleAuthAccounts() {
      const accountIds = this.data.authAccounts
        .filter((item) => item.accountStatus !== 'frozen')
        .map((item) => item.accountId);
      this.setData({ selectedAuthAccountIds: accountIds });
      this.applyAuthPersonnelFilter(this.data.authSearch);
    },

    clearAuthSelection() {
      this.setData({
        selectedAuthClaimIds: [],
        selectedAuthEligiblePersonIds: [],
        selectedAuthAccountIds: []
      });
      this.applyAuthPersonnelFilter(this.data.authSearch);
    },

    async issueAuthClaimCode(e) {
      const claimId = String(e.currentTarget.dataset.id || '');
      const name = String(e.currentTarget.dataset.name || '');
      if (this.data.authActionLoadingKey) return;
      if (!claimId) return showActionIssue('changed');
      const claimRow = (this._authPendingClaimsRaw || []).find((item) => String(item.id || '') === claimId);
      this.setData({ authActionLoadingKey: 'claim-' + claimId });
      try {
        const result = await callFunction({ name: 'admin/auth/claims', data: {
          action: 'issue_code', claimId,
          expiresInHours: this.data.verificationCodeHours
        } });
        if (result.status !== 'success' || !result.verificationCode) {
          throw createResultError(result);
        }
        this._authPendingClaimsRaw = (this._authPendingClaimsRaw || []).map((item) =>
          item.id === claimId ? Object.assign({}, item, { hasActiveCode: true }) : item);
        this.setData(issuedCodesDialogData('verification', [{
          key: claimId,
          personName: name,
          studentId: claimRow ? claimRow.studentId : '',
          code: result.verificationCode
        }]));
        this.applyAuthPersonnelFilter(this.data.authSearch);
      } catch (error) {
        showShortToast(getErrorText(error, localeCopy.copy_9662ceba48));
      } finally {
        this.setData({ authActionLoadingKey: '' });
      }
    },

    async issueSelectedAuthClaimCodes() {
      const ids = this.data.selectedAuthClaimIds || [];
      if (this.data.authActionLoadingKey) return;
      if (!ids.length) return showActionIssue('changed');
      const claimRowsById = {};
      (this._authPendingClaimsRaw || []).forEach((item) => { claimRowsById[item.id] = item; });
      const batchRequest = this.beginAuthBatchOperation('claim-batch');
      try {
        const batchResult = await this.runBatchedAuthAction({
          name: 'admin/auth/claims', action: 'issue_codes', idField: 'claimIds',
          ids, batchSize: 50, failureMessage: localeCopy.copy_9662ceba48,
          extraData: { expiresInHours: this.data.verificationCodeHours }
        });
        const issued = flattenIssued(batchResult).map((item) => ({
          key: item.claimId,
          personName: claimRowsById[item.claimId] && claimRowsById[item.claimId].name || localeCopy.copy_87e91ac4b4,
          studentId: claimRowsById[item.claimId] ? claimRowsById[item.claimId].studentId : '',
          code: item.verificationCode
        }));
        const selected = new Set(issued.map((item) => item.key));
        this._authPendingClaimsRaw = (this._authPendingClaimsRaw || []).map((item) =>
          selected.has(item.id) ? Object.assign({}, item, { hasActiveCode: true }) : item);
        this.setData(issuedCodesDialogData('verification', issued, { selectedAuthClaimIds: [] }));
        this.applyAuthPersonnelFilter(this.data.authSearch);
        if (batchResult.failures.length) showShortToast(localeCopy.copy_35ca909941);
      } catch (error) {
        showShortToast(getErrorText(error, localeCopy.copy_9662ceba48));
      } finally {
        if (orgSession.isRequestCurrent(this, batchRequest)) this.setData({ authActionLoadingKey: '' });
      }
    },

    async issueSelectedInitialCodes() {
      const ids = this.data.selectedAuthEligiblePersonIds || [];
      if (this.data.authActionLoadingKey) return;
      if (!ids.length) return showActionIssue('changed');
      const batchRequest = this.beginAuthBatchOperation('invite-batch');
      try {
        const batchResult = await this.runBatchedAuthAction({
          name: 'admin/auth/claims', action: 'issue_invites', idField: 'personIds',
          ids, batchSize: 100, failureMessage: localeCopy.copy_9662ceba48,
          extraData: {
            organizationId: this.data.authScopeOrganizationId,
            expiresInHours: this.data.verificationCodeHours
          }
        });
        const issued = flattenIssued(batchResult).map((item) => ({
          key: item.inviteId || item.personId,
          personId: item.personId,
          personName: item.name,
          studentId: item.studentId,
          code: item.code
        }));
        const selected = new Set(issued.map((item) => item.personId));
        this._authEligiblePeopleRaw = (this._authEligiblePeopleRaw || []).map((item) =>
          selected.has(item.personId) ? Object.assign({}, item, { hasActiveInvite: true }) : item);
        this.setData(issuedCodesDialogData('verification', issued, { selectedAuthEligiblePersonIds: [] }));
        this.applyAuthPersonnelFilter(this.data.authSearch);
        if (batchResult.failures.length) showShortToast(localeCopy.copy_35ca909941);
      } catch (error) {
        showShortToast(getErrorText(error, localeCopy.copy_9662ceba48));
      } finally {
        if (orgSession.isRequestCurrent(this, batchRequest)) this.setData({ authActionLoadingKey: '' });
      }
    },

    async revokeSelectedInitialCodes() {
      const ids = this.data.selectedAuthEligiblePersonIds || [];
      if (this.data.authActionLoadingKey) return;
      if (!ids.length) return showActionIssue('changed');
      const batchRequest = this.beginAuthBatchOperation('invite-revoke');
      try {
        const batchResult = await this.runBatchedAuthAction({
          name: 'admin/auth/claims', action: 'revoke_invites', idField: 'personIds',
          ids, batchSize: 100, failureMessage: localeCopy.copy_8351ecc192,
          extraData: { organizationId: this.data.authScopeOrganizationId }
        });
        const selected = new Set(batchResult.completedIds);
        this._authEligiblePeopleRaw = (this._authEligiblePeopleRaw || []).map((item) =>
          selected.has(item.personId) ? Object.assign({}, item, { hasActiveInvite: false }) : item);
        this.setData({ selectedAuthEligiblePersonIds: [] });
        this.applyAuthPersonnelFilter(this.data.authSearch);
        showShortToast(batchResult.failures.length ? localeCopy.copy_fe17a0abf0 : localeCopy.copy_4b5b472953,
          batchResult.failures.length ? 'none' : 'success');
      } catch (error) {
        showShortToast(getErrorText(error, localeCopy.copy_8351ecc192));
      } finally {
        if (orgSession.isRequestCurrent(this, batchRequest)) this.setData({ authActionLoadingKey: '' });
      }
    },

    openAuthRecoveryDialog(e) {
      if (!this.canOperateHrAccount('approveRecovery')) return showActionIssue('forbidden');
      const id = String(e.currentTarget.dataset.id || '');
      const pending = (this._authRecoveryRequestsRaw || []).find((item) => item.id === id)
        || (() => {
          const row = (this._hrProfileRawRows || []).find((item) => item.auth && item.auth.pendingRecoveryId === id);
          return row ? Object.assign({}, row, { id }) : null;
        })();
      if (pending) this._openMemberAccountDialog({ showAuthRecoveryDialog: true, pendingAuthRecovery: pending });
    },

    closeAuthRecoveryDialog() {
      if (this.data.authActionLoadingKey) return;
      this.setData({ showAuthRecoveryDialog: false, pendingAuthRecovery: null });
    },

    retryDetailHrSecurity() {
      const row = this.data.detailHrGovernance;
      if (row && !this.data.detailHrReadOnly) return this.loadDetailHrSecurity(row.personId);
    },

    async loadDetailHrSecurity(personId, detailRequestId) {
      if (!this.canLoadHrAccountSecurity(this.data.detailHrGovernance)) return;
      if (!personId) return;
      const expectedPersonId = String(personId);
      const expectedRequestId = Number(detailRequestId || this._hrPersonDetailRequestId || 0);
      const request = orgSession.beginRequest(this, 'hrAccountSecurity');
      const current = () => orgSession.isRequestCurrent(this, request)
        && Number(this._hrPersonDetailRequestId || 0) === expectedRequestId
        && String((this.data.detailHrGovernance || {}).personId || '') === expectedPersonId
        && this.data.showHrPersonDetail;
      if (this.data.detailHrSecurityFailed) this.setData({ detailHrSecurityFailed: false });
      try {
        const result = await callFunction({ name: 'admin/auth/security', data: { personId } });
        if (!current()) return;
        const operations = result && result.accountOperations;
        const sessionOnly = operations && operations.revokeSession === true && !operations.read && !operations.resetPassphrase
          && Array.isArray(result.sessions);
        if (!result || result.status !== 'success' || (!sessionOnly && typeof result.passphraseSet !== 'boolean')) {
          this.setData({ detailHrSecurity: null, detailHrSecurityFailed: true });
          return;
        }
        const directoryAuth = this.data.detailHrGovernance.auth || {};
        const passphraseSet = sessionOnly
          ? (operations.revokePassphrase && typeof directoryAuth.hasPassphrase === 'boolean' ? directoryAuth.hasPassphrase : null)
          : result.passphraseSet;
        const sessions = (result.sessions || []).map(function(item) {
          return Object.assign({}, item, {
            lastSeenText: item.lastSeenAt
              ? formatAuditDetailTime(item.lastSeenAt, item.lastSeenAtReviewStatus)
              : localeCopy.copy_cb56cac0f1
          });
        });
        // 设备维度：同一台设备的多次登录合成一条；服务端未返回 devices 时退回会话维度。
        const deviceRows = Array.isArray(result.devices) && result.devices.length
          ? result.devices
          : sessions.map(function(item) {
            return Object.assign({}, item, {
              deviceKey: '',
              sessionId: item.id,
              sessionCount: 1,
              recognized: item.recognized !== false
            });
          });
        const devices = deviceRows.map(function(item) {
          const sessionId = String(item.sessionId || '');
          const deviceKey = String(item.deviceKey || '');
          return Object.assign({}, item, {
            sessionId,
            deviceKey,
            _rowKey: deviceKey ? 'device:' + deviceKey : 'session:' + sessionId,
            lastSeenText: item.lastSeenAt
              ? formatAuditDetailTime(item.lastSeenAt, item.lastSeenAtReviewStatus)
              : localeCopy.copy_cb56cac0f1
          });
        });
        this.setData({
          detailHrSecurity: {
            personId: expectedPersonId,
            account: result.account || null,
            accountExists: Boolean(result.accountExists),
            accountOperations: result.accountOperations || null,
            bindingStatus: result.bindingStatus || '',
            passphraseSet,
            sessions,
            devices
          }
        });
      } catch (error) {
        if (current()) this.setData({ detailHrSecurity: null, detailHrSecurityFailed: true });
      }
    },

    releaseMemberDetailInput() {
      cancelMemberKeyboardWait.call(this);
      if (this._dialogFocus && this._dialogFocus.body === 'profileReject') {
        dialogFocus.stop(this);
        if (typeof wx.hideKeyboard === 'function') {
          try { wx.hideKeyboard({}); } catch (_) {}
        }
      } else if (this._dialogFocus && this._dialogFocus.body === 'member') dialogFocus.stop(this);
    },

    toggleDetailPassphraseForm() {
      if (this.data.authActionLoadingKey || this.data.savingDetailHr || this.data.authMemberConfirmVisible || this.data.showAuthRecoveryDialog || this.data.profileRejectVisible
        || this._memberKeyboardWait || this.data.memberPassphraseNoticeVisible) return;
      if (!this.data.showDetailPassphraseForm && !this.canOperateHrAccount('resetPassphrase')) return this.showMemberPassphraseNotice(governanceCopy.passphraseForbidden);
      this.setData({
        showDetailPassphraseForm: !this.data.showDetailPassphraseForm,
        memberPassphraseSession: this.data.memberPassphraseSession + 1,
        detailPassphraseError: '',
        detailHrPassphraseInput: ''
      });
    },

    onDetailPassphraseInput(e) {
      // 切换人员或弹窗移除原生框后，旧框迟到的输入不能覆盖当前草稿。
      const dataset = e.currentTarget && e.currentTarget.dataset;
      if (!dataset || Number(dataset.passphraseSession) !== this.data.memberPassphraseSession) return;
      if (this.data.savingDetailHr || this.data.authActionLoadingKey || !this.data.showDetailPassphraseForm
        || this.data.authMemberConfirmVisible || this.data.showAuthRecoveryDialog || this.data.profileRejectVisible || this._memberKeyboardWait || this.data.memberPassphraseNoticeVisible) return;
      if (!this.canOperateHrAccount('resetPassphrase')) return this.rejectMemberPassphrase(governanceCopy.passphraseForbidden);
      this.setData({ detailHrPassphraseInput: String(e.detail.value || ''), detailPassphraseError: '' });
    },

    showMemberPassphraseNotice(content, title = governanceCopy.passphraseNotSaved) {
      if (this.data.memberPassphraseNoticeVisible) return;
      // 从收键盘到关闭提示都冻结底层口令。旧窗口的回调不能解锁新窗口。
      const notice = this._memberPassphraseNotice = {};
      this.setData({ memberPassphraseNoticeVisible: true, memberPassphraseSession: this.data.memberPassphraseSession + 1 });
      dialogFocus.stop(this);
      appToast.showModal({ title, content, showCancel: false, confirmText: governanceCopy.passphraseDismiss }).then(() => {
        if (this._memberPassphraseNotice !== notice) return;
        this._memberPassphraseNotice = null;
        this.setData({ memberPassphraseNoticeVisible: false });
      });
    },

    rejectMemberPassphrase(message, keepDraft = false) {
      if (keepDraft) {
        this.setData({ detailPassphraseError: message });
      } else {
        this.setData({ detailHrSecurity: null, detailHrPassphraseInput: '', showDetailPassphraseForm: false, detailPassphraseError: '' });
      }
      // 未知结果可能已经写入，禁止展示原始异常信息或自动重放。
      if (message) this.showMemberPassphraseNotice(message);
      else this.showMemberPassphraseNotice(governanceCopy.passphraseUnknownHelp, governanceCopy.passphraseResultUnknown);
      if (!keepDraft) return this.retryDetailHrSecurity();
    },

    memberPassphraseIssue() {
      const row = this.data.detailHrGovernance;
      const security = this.data.detailHrSecurity;
      if (!row || !row.personId || this.data.detailHrReadOnly) return governanceCopy.passphraseMemberUnavailable;
      if (!this.canOperateHrAccount('resetPassphrase')) return governanceCopy.passphraseForbidden;
      if (!security || security.personId !== row.personId || typeof security.passphraseSet !== 'boolean') {
        return governanceCopy.passphraseReadFailed;
      }
      return '';
    },

    // 同一详情内所有账号确认共用收键盘、目标校验和输入批次，先点的动作先完成。
    _openMemberAccountDialog(fields, options = {}) {
      if (this._memberKeyboardWait || this.data.authMemberConfirmVisible || this.data.showAuthRecoveryDialog || this.data.profileRejectVisible
        || this.data.savingDetailHr || this.data.memberPassphraseNoticeVisible || this.data.authActionLoadingKey) return;
      const hrId = this.data.detailHrId;
      const personId = (this.data.detailHrGovernance || {}).personId;
      const target = options.targets && options.targets[0];
      if (!options.isBatch && (!this.data.showHrPersonDetail
        || fields.authMemberConfirmHrId && fields.authMemberConfirmHrId !== hrId
        || fields.authMemberConfirmPersonId && fields.authMemberConfirmPersonId !== personId
        || target && (target.hrId !== String(hrId || '') || target.personId !== String(personId || '')))) return;
      const request = orgSession.beginRequest(this, 'memberPassphraseConfirm');
      const detailId = this._hrPersonDetailRequestId;
      const waiting = this._memberKeyboardWait = {};
      const open = () => {
        if (this._memberKeyboardWait !== waiting) return;
        cancelMemberKeyboardWait.call(this);
        if (!orgSession.isRequestCurrent(this, request) || detailId !== this._hrPersonDetailRequestId
          || this.data.authMemberConfirmVisible || this.data.showAuthRecoveryDialog || this.data.profileRejectVisible || this.data.authActionLoadingKey
          || this.data.savingDetailHr || this.data.memberPassphraseNoticeVisible
          || (!options.isBatch && (!this.data.showHrPersonDetail || this.data.detailHrId !== hrId
            || (this.data.detailHrGovernance || {}).personId !== personId))) return;
        if (fields.authMemberConfirmVisible) this._authMemberConfirmPayload = Object.freeze({
          action: fields.authMemberConfirmAction, detailId, request, hrId, personId,
          isBatch: options.isBatch, targets: options.targets, expectedPassphraseSet: options.expectedPassphraseSet
        });
        this.setData(Object.assign({}, fields, { memberPassphraseSession: this.data.memberPassphraseSession + 1 }));
      };
      dialogFocus.stop(this);
      if (typeof wx.hideKeyboard !== 'function') return open();
      // 与消息弹框一致，兼容无活动输入时不回调的宿主。迟到的回调不能重开确认。
      waiting.timer = setTimeout(open, 300);
      try { wx.hideKeyboard({ complete: open }); } catch (_) { open(); }
    },

    saveDetailMemberPassphrase() {
      if (this._memberKeyboardWait || this.data.memberPassphraseNoticeVisible) return;
      if (!this.data.showHrPersonDetail || this.data.showAuthRecoveryDialog || this.data.profileRejectVisible || !this.data.showDetailPassphraseForm || this.data.savingDetailHr || this.data.authActionLoadingKey || this.data.authMemberConfirmVisible) return;
      const issue = this.memberPassphraseIssue();
      if (issue) return this.rejectMemberPassphrase(issue);
      const row = this.data.detailHrGovernance;
      const reset = this.data.detailHrSecurity.passphraseSet;
      const value = this.data.detailHrPassphraseInput.trim();
      if (!value) return this.rejectMemberPassphrase(governanceCopy.passphraseEmpty, true);
      const length = Array.from(value).length;
      if (length < 12 || length > 128) return this.rejectMemberPassphrase(governanceCopy.passphraseLengthInvalid, true);
      this._openMemberAccountDialog({
        authMemberConfirmVisible: true,
        authMemberConfirmAction: 'passphrase-save',
        authMemberConfirmActionLabel: reset ? governanceCopy.resetPassphraseAction : authorizationCopy.save,
        authMemberConfirmTitle: reset ? authorizationCopy.capabilityNames['auth.accounts.resetPassphrase'] : adminCopy.copy_4a52a9d301,
        authMemberConfirmMessage: reset ? governanceCopy.resetPassphraseConfirmation : governanceCopy.setPassphraseConfirmation,
        authMemberConfirmPersonId: String(row.personId || ''),
        authMemberConfirmHrId: String(this.data.detailHrId || ''),
        authMemberConfirmName: String(row.name || localeCopy.copy_b04a71edad)
      }, { expectedPassphraseSet: reset });
    },

    async submitDetailMemberPassphrase(personId, expectedPassphraseSet) {
      const value = this.data.detailHrPassphraseInput;
      const row = this.data.detailHrGovernance;
      if (!this.data.showHrPersonDetail || !row || row.personId !== personId || this.data.authActionLoadingKey || this.data.savingDetailHr) return;
      const issue = this.memberPassphraseIssue();
      if (issue) return this.rejectMemberPassphrase(issue);
      if (this.data.detailHrSecurity.passphraseSet !== expectedPassphraseSet) {
        return this.rejectMemberPassphrase(governanceCopy.passphraseChangedHelp);
      }
      if (!value.trim()) return this.rejectMemberPassphrase(governanceCopy.passphraseEmpty, true);
      this.setData({ authActionLoadingKey: 'member-passphrase-save' });
      const detailId = this._hrPersonDetailRequestId;
      const request = orgSession.beginRequest(this, 'memberPassphraseSave');
      const current = () => orgSession.isRequestCurrent(this, request) && this._hrPersonDetailRequestId === detailId && this.data.showHrPersonDetail
        && (this.data.detailHrGovernance || {}).personId === personId;
      try {
        const result = await callFunction({ name: 'admin/auth/security/passphrase', data: { personId, value, expectedPassphraseSet } });
        if (!current()) return;
        if (!result || result.status !== 'success' || result.passphraseSet !== true) {
          throw createResultError(result);
        }
        const patch = { hasPassphrase: true };
        if (result.accountInitialized) patch.status = 'verified';
        this.patchHrGovernanceBatch([{ personId, patch, rowPatch: { accountId: String(result.accountId || row.accountId || '') } }], {
          showDetailPassphraseForm: false,
          detailHrPassphraseInput: '',
          'detailHrSecurity.accountExists': true,
          'detailHrSecurity.passphraseSet': true
        });
      } catch (error) {
        if (!current() || error.statusCode === 401 || error.status === 'org_context_required') return;
        const code = error.code || error.status;
        if (code === 'passphrase_length_invalid') return this.rejectMemberPassphrase(governanceCopy.passphraseLengthInvalid, true);
        if (code === 'weak_passphrase') return this.rejectMemberPassphrase(governanceCopy.passphraseWeakHelp, true);
        if (code === 'method_disabled') return this.rejectMemberPassphrase(governanceCopy.passphraseDisabledHelp);
        if (code === 'passphrase_status_changed') return this.rejectMemberPassphrase(governanceCopy.passphraseChangedHelp);
        if (code === 'member_not_found') return this.rejectMemberPassphrase(governanceCopy.passphraseMemberUnavailable);
        if (error.statusCode === 403 || ['permission_denied', 'forbidden', 'authorization_forbidden'].includes(code)) {
          return this.rejectMemberPassphrase(governanceCopy.passphraseForbidden);
        }
        return this.rejectMemberPassphrase();
      } finally {
        if (orgSession.isRequestCurrent(this, request)) this.setData({ authActionLoadingKey: '' });
      }
      await this.loadDetailHrSecurity(personId, detailId);
      if (!current()) return;
      if (this.data.detailHrSecurityFailed) {
        return this.showMemberPassphraseNotice(governanceCopy.passphraseSavedReadFailed, governanceCopy.passphraseSaved);
      }
      showShortToast(localeCopy.copy_cd01c4669c, 'success');
    },

    requestMemberDeviceRevoke(e) {
      if (!this.canOperateHrAccount('revokeSession')) return showActionIssue('forbidden');
      const rowKey = String((e.currentTarget.dataset || {}).rowKey || '');
      const security = this.data.detailHrSecurity;
      const row = this.getHrGovernanceRow(this.data.detailHrId);
      if (this.data.authActionLoadingKey) return;
      if (!rowKey || !security || !row) return showActionIssue('changed');
      const device = (security.devices || []).find(function(item) { return item._rowKey === rowKey; });
      if (!device) return showActionIssue('changed');
      this._openMemberAccountDialog({
        authMemberConfirmVisible: true,
        authMemberConfirmAction: 'device-revoke',
        authMemberConfirmActionLabel: localeCopy.copy_c3f53dd501,
        authMemberConfirmTitle: device.sessionId ? localeCopy.endSessionTitle : localeCopy.signOutDeviceTitle,
        authMemberConfirmMessage: (device.sessionId ? localeCopy.endSessionBody : localeCopy.signOutDeviceBody)(String(device.deviceLabel || localeCopy.copy_e169da88b9)),
        authMemberConfirmPersonId: String(row.personId || ''),
        authMemberConfirmHrId: String(this.data.detailHrId || ''),
        authMemberConfirmName: String(row.name || localeCopy.copy_b04a71edad),
        authMemberConfirmDeviceRowKey: rowKey,
        authMemberConfirmFrozen: false
      });
    },

    requestMemberPassphraseClear() {
      if (!this.canOperateHrAccount('revokePassphrase')) return showActionIssue('forbidden');
      const row = this.getHrGovernanceRow(this.data.detailHrId);
      if (this.data.authActionLoadingKey) return;
      const security = this.data.detailHrSecurity;
      if (!row || !security || !row.personId || security.personId !== row.personId
        || security.passphraseSet !== true) return showActionIssue('changed');
      this._openMemberAccountDialog({
        authMemberConfirmVisible: true,
        authMemberConfirmAction: 'passphrase-clear',
        authMemberConfirmActionLabel: localeCopy.copy_5cde2d7c64,
        authMemberConfirmTitle: localeCopy.copy_f8990cda8e,
        authMemberConfirmMessage: governanceCopy.revokePassphraseConfirmation,
        authMemberConfirmPersonId: String(row.personId || ''),
        authMemberConfirmHrId: String(this.data.detailHrId || ''),
        authMemberConfirmName: String(row.name || localeCopy.copy_b04a71edad),
        authMemberConfirmDeviceRowKey: '',
        authMemberConfirmFrozen: false
      });
    },

    async revokeMemberDevice(rowKey) {
      if (!this.canOperateHrAccount('revokeSession')) return showActionIssue('forbidden');
      const row = this.getHrGovernanceRow(this.data.detailHrId);
      const personId = String(row && row.personId || '');
      const security = this.data.detailHrSecurity || {};
      const device = (security.devices || []).find(function(item) { return item._rowKey === rowKey; });
      if (this.data.authActionLoadingKey) return;
      if (!device || !personId || security.personId !== personId) return showActionIssue('changed');
      const targetSessionId = String(device.sessionId || '');
      const request = orgSession.beginRequest(this, 'memberDeviceRevoke');
      const detailId = this._hrPersonDetailRequestId;
      const current = () => orgSession.isRequestCurrent(this, request) && this._hrPersonDetailRequestId === detailId
        && this.data.showHrPersonDetail && (this.data.detailHrGovernance || {}).personId === personId;
      this.setData({ authActionLoadingKey: 'member-device-revoke' });
      try {
        const result = await callFunction({
          name: 'admin/auth/security/sessions/revoke',
          data: targetSessionId
            ? { personId, sessionId: targetSessionId }
            : { personId, deviceKey: String(device.deviceKey || '') }
        });
        if (!current()) return;
        if (!result || result.status !== 'success') {
          throw createResultError(result);
        }
        const removedCount = Math.max(Number(result.revokedCount || (targetSessionId ? 1 : 0)), 1);
        const devices = (security.devices || []).filter(function(item) { return item._rowKey !== rowKey; });
        const changes = { 'detailHrSecurity.devices': devices };
        if (targetSessionId) changes['detailHrSecurity.sessions'] = (security.sessions || []).filter(item => String(item.id) !== targetSessionId);
        const auth = this.data.detailHrGovernance.auth || {};
        if (typeof auth.activeSessionCount === 'number') {
          changes['detailHrGovernance.auth.activeSessionCount'] = Math.max(auth.activeSessionCount - removedCount, 0);
        }
        this.setData(changes);
        showShortToast(targetSessionId ? localeCopy.endSessionDone : localeCopy.signOutDeviceDone, 'success');
      } catch (error) {
        if (current()) showShortToast(getErrorText(error, localeCopy.copy_bff49f783f));
      } finally {
        if (orgSession.isRequestCurrent(this, request)) this.setData({ authActionLoadingKey: '' });
      }
    },

    async clearMemberPassphrase() {
      if (!this.canOperateHrAccount('revokePassphrase')) return showActionIssue('forbidden');
      const row = this.getHrGovernanceRow(this.data.detailHrId);
      const personId = String(row && row.personId || '');
      const detailId = this._hrPersonDetailRequestId;
      if (this.data.authActionLoadingKey || !this.data.showHrPersonDetail || this.data.savingDetailHr) return;
      const request = orgSession.beginRequest(this, 'memberPassphraseClear');
      const current = () => orgSession.isRequestCurrent(this, request) && this._hrPersonDetailRequestId === detailId && this.data.showHrPersonDetail
        && (this.data.detailHrGovernance || {}).personId === personId;
      if (!personId || !current() || !this.data.detailHrSecurity || this.data.detailHrSecurity.personId !== personId
        || this.data.detailHrSecurity.passphraseSet !== true) return showActionIssue('changed');
      this.setData({ authActionLoadingKey: 'member-passphrase-clear' });
      try {
        const result = await callFunction({ name: 'admin/auth/security/passphrase/revoke', data: { personId } });
        if (!current()) return;
        if (!result || result.status !== 'success') {
          throw createResultError(result);
        }
        this.patchHrGovernanceBatch([{ personId, patch: { hasPassphrase: false } }], { 'detailHrSecurity.passphraseSet': false });
        showShortToast(localeCopy.copy_8986ce443d, 'success');
      } catch (error) {
        if (current()) showShortToast(getErrorText(error, localeCopy.copy_bff49f783f));
      } finally {
        if (orgSession.isRequestCurrent(this, request)) this.setData({ authActionLoadingKey: '' });
        if (current()) await this.loadDetailHrSecurity(personId, detailId);
      }
    },

    requestAuthAccountFreeze(e) {
      if (!this.canOperateHrAccount('freeze')) return showActionIssue('forbidden');
      const personId = String(e.currentTarget.dataset.id || '');
      const frozen = e.currentTarget.dataset.frozen === true
        || e.currentTarget.dataset.frozen === 'true';
      if (this.data.authActionLoadingKey) return;
      if (!personId) return showActionIssue('changed');
      const row = this.getHrGovernanceRow(e.currentTarget.dataset.hrId);
      this._openMemberAccountDialog({
        authMemberConfirmVisible: true,
        authMemberConfirmAction: 'freeze',
        authMemberConfirmActionLabel: frozen ? adminCopy.copy_b059d32042 : localeCopy.copy_b88a1260e3,
        authMemberConfirmTitle: frozen ? adminCopy.copy_b059d32042 : localeCopy.copy_eb1ebe5d11,
        authMemberConfirmMessage: frozen ? governanceCopy.unfreezeAccountConfirmation : governanceCopy.freezeAccountConfirmation,
        authMemberConfirmPersonId: personId,
        authMemberConfirmHrId: String(e.currentTarget.dataset.hrId || ''),
        authMemberConfirmName: String(row && row.name || localeCopy.copy_b04a71edad),
        authMemberConfirmFrozen: frozen
      });
    },

    requestHrWechatUnbind(e) {
      if (!this.canOperateHrAccount('unbindWechat')) return showActionIssue('forbidden');
      const hrId = String(e.currentTarget.dataset.hrId || this.data.detailHrId || '');
      const row = this.getHrGovernanceRow(hrId);
      if (this.data.authActionLoadingKey) return;
      if (!row || !row.canUnbindWechat) return showActionIssue('changed');
      this._openMemberAccountDialog({
        authMemberConfirmVisible: true,
        authMemberConfirmAction: 'unbind',
        authMemberConfirmActionLabel: localeCopy.copy_b86e259dd7,
        authMemberConfirmTitle: localeCopy.copy_71962e6b30,
        authMemberConfirmMessage: governanceCopy.unbindWechatConfirmation,
        authMemberConfirmPersonId: String(row.personId || ''),
        authMemberConfirmHrId: hrId,
        authMemberConfirmName: String(row.name || localeCopy.copy_b04a71edad),
        authMemberConfirmFrozen: false
      });
    },

    closeAuthMemberConfirm() {
      if (this.data.authActionLoadingKey) return;
      this._authMemberConfirmPayload = null;
      this.setData({
        authMemberConfirmVisible: false,
        authMemberConfirmAction: '',
        authMemberConfirmActionLabel: '',
        authMemberConfirmTitle: '',
        authMemberConfirmMessage: '',
        authMemberConfirmPersonId: '',
        authMemberConfirmHrId: '',
        authMemberConfirmName: '',
        authMemberConfirmFrozen: false,
        authMemberConfirmDeviceRowKey: ''
      });
    },

    confirmAuthMemberAction() {
      const action = this.data.authMemberConfirmAction;
      const personId = this.data.authMemberConfirmPersonId;
      const hrId = this.data.authMemberConfirmHrId;
      if (!action || !this.data.authMemberConfirmVisible || this.data.authActionLoadingKey) return;
      const payload = this._authMemberConfirmPayload;
      if (!payload || payload.action !== action || payload.detailId !== this._hrPersonDetailRequestId
        || !orgSession.isRequestCurrent(this, payload.request)
        || (!payload.isBatch && (!this.data.showHrPersonDetail || payload.hrId !== this.data.detailHrId
          || payload.personId !== (this.data.detailHrGovernance || {}).personId))) return this.closeAuthMemberConfirm();
      if (action === 'verification-code-revoke' || action === 'recovery-code-revoke') {
        const allowed = action === 'verification-code-revoke' ? this.data.canVerifyIdentity
          : payload.isBatch ? this.data.canGlobalAccountManage : this.canOperateHrAccount('manageRecoveryCode');
        if (!allowed) return showActionIssue('forbidden');
      }
      this._authMemberConfirmPayload = null;
      this.setData({ authMemberConfirmVisible: false });
      if (action === 'freeze') {
        this.toggleAuthAccountFrozen({
          currentTarget: { dataset: { id: personId, hrId, frozen: this.data.authMemberConfirmFrozen } }
        });
      } else if (action === 'unbind') {
        this.unbindHrWechat({ currentTarget: { dataset: { hrId } } });
      } else if (action === 'device-revoke') {
        this.revokeMemberDevice(this.data.authMemberConfirmDeviceRowKey);
      } else if (action === 'passphrase-save' || action === 'passphrase-clear') {
        if (action === 'passphrase-clear') return this.clearMemberPassphrase();
        return this.submitDetailMemberPassphrase(personId, payload.expectedPassphraseSet);
      } else if (action === 'verification-code-revoke') {
        this._revokeHrVerificationTargets(payload.targets, payload.isBatch);
      } else if (action === 'recovery-code-revoke') {
        this._revokeHrRecoveryTargets(payload.targets, payload.isBatch);
      }
    },

    async approveAuthRecovery() {
      if (!this.canOperateHrAccount('approveRecovery')) return showActionIssue('forbidden');
      const pending = this.data.pendingAuthRecovery;
      if (this.data.authActionLoadingKey) return;
      if (!pending) return showActionIssue('changed');
      this.setData({ authActionLoadingKey: 'recovery-' + pending.id });
      try {
        const result = await callFunction({ name: 'admin/auth/recoveries', data: {
          action: 'approve', recoveryRequestId: pending.id
        } });
        if (result.status !== 'success') throw createResultError(result);
        this._authRecoveryRequestsRaw = (this._authRecoveryRequestsRaw || [])
          .filter((item) => item.id !== pending.id);
        this.patchHrGovernance(pending.personId, {
          pendingRecoveryId: '',
          status: 'verified',
          hasActiveBinding: true,
          activeSessionCount: 0
        }, { wxBindStatus: 'bound' });
        this.setData({ showAuthRecoveryDialog: false, pendingAuthRecovery: null });
        this.applyAuthPersonnelFilter(this.data.authSearch);
        showShortToast(localeCopy.copy_dc71c071bc, 'success');
      } catch (error) {
        showShortToast(getErrorText(error, localeCopy.copy_0531ed9e78));
      } finally {
        this.setData({ authActionLoadingKey: '' });
      }
    },

    async toggleAuthAccountFrozen(e) {
      if (!this.canOperateHrAccount('freeze')) return showActionIssue('forbidden');
      const personId = String(e.currentTarget.dataset.id || '');
      const frozen = e.currentTarget.dataset.frozen === true
        || e.currentTarget.dataset.frozen === 'true';
      if (this.data.authActionLoadingKey) return;
      if (!personId) return showActionIssue('changed');
      this.setData({ authActionLoadingKey: 'freeze-' + personId });
      try {
        const result = await callFunction({ name: 'admin/auth/accounts', data: {
          action: frozen ? 'unfreeze' : 'freeze', personId
        } });
        if (result.status !== 'success') throw createResultError(result);
        const nextStatus = result.accountStatus || (frozen ? 'verified' : 'frozen');
        const rawIndex = (this._authAccountsRaw || []).findIndex((item) => item.personId === personId);
        const currentRow = rawIndex >= 0 ? this._authAccountsRaw[rawIndex] : null;
        const nextRow = currentRow ? decorateAccount(Object.assign({}, currentRow, {
          accountStatus: nextStatus
        })) : null;
        if (rawIndex >= 0 && nextRow) this._authAccountsRaw[rawIndex] = nextRow;
        const visibleIndex = (this.data.authAccounts || []).findIndex((item) => item.personId === personId);
        const updates = {};
        if (visibleIndex >= 0 && nextRow) updates['authAccounts[' + visibleIndex + ']'] = nextRow;
        if (nextStatus === 'frozen') {
          updates.selectedAuthAccountIds = (this.data.selectedAuthAccountIds || [])
            .filter((accountId) => accountId !== (currentRow && currentRow.accountId));
        }
        const patch = nextStatus === 'frozen'
          ? { status: nextStatus, activeSessionCount: 0, pendingRecoveryId: '' }
          : { status: nextStatus };
        this.patchHrGovernanceBatch([{ personId, patch }], updates);
        showShortToast(frozen ? localeCopy.copy_5b583a7975 : localeCopy.copy_4defd9babd, 'success');
      } catch (error) {
        showShortToast(getErrorText(error, localeCopy.copy_89be75a701));
      } finally {
        this.setData({ authActionLoadingKey: '' });
      }
    },

    async issueSelectedRecoveryCodes() {
      if (!this.data.canGlobalAccountManage) return showActionIssue('forbidden');
      const ids = this.data.selectedAuthAccountIds || [];
      if (this.data.authActionLoadingKey) return;
      if (!ids.length) return showActionIssue('changed');
      const batchRequest = this.beginAuthBatchOperation('recovery-code');
      try {
        const batchResult = await this.runBatchedAuthAction({
          name: 'admin/auth/recoveries', action: 'issue_codes', idField: 'accountIds',
          ids, batchSize: 100, failureMessage: localeCopy.copy_9662ceba48,
          extraData: { organizationId: this.data.authScopeOrganizationId }
        });
        const accountsById = new Map((this._authAccountsRaw || []).map((item) => [String(item.accountId || ''), item]));
        const issued = flattenIssued(batchResult).map((item) => {
          const account = accountsById.get(String(item.accountId || ''));
          return {
            key: item.accountId,
            personName: item.name || account && account.name || localeCopy.copy_6e1cafa10a,
            studentId: item.studentId || account && account.studentId || '',
            code: item.code
          };
        });
        const selected = new Set(issued.map((item) => item.key));
        this._authAccountsRaw = (this._authAccountsRaw || []).map((item) =>
          selected.has(item.accountId) ? Object.assign({}, item, { hasRecoveryCode: true }) : item);
        this.setData(issuedCodesDialogData('recovery', issued, { selectedAuthAccountIds: [] }));
        this.applyAuthPersonnelFilter(this.data.authSearch);
        if (batchResult.failures.length) showShortToast(localeCopy.copy_35ca909941);
      } catch (error) {
        showShortToast(getErrorText(error, localeCopy.copy_9662ceba48));
      } finally {
        if (orgSession.isRequestCurrent(this, batchRequest)) this.setData({ authActionLoadingKey: '' });
      }
    },

    async revokeSelectedRecoveryCodes() {
      if (!this.data.canGlobalAccountManage) return showActionIssue('forbidden');
      const ids = this.data.selectedAuthAccountIds || [];
      if (this.data.authActionLoadingKey) return;
      if (!ids.length) return showActionIssue('changed');
      const batchRequest = this.beginAuthBatchOperation('recovery-code-revoke');
      try {
        const batchResult = await this.runBatchedAuthAction({
          name: 'admin/auth/recoveries', action: 'revoke_codes', idField: 'accountIds',
          ids, batchSize: 100, failureMessage: localeCopy.copy_8351ecc192,
          extraData: { organizationId: this.data.authScopeOrganizationId }
        });
        const selected = new Set(batchResult.completedIds);
        this._authAccountsRaw = (this._authAccountsRaw || []).map((item) =>
          selected.has(item.accountId) ? Object.assign({}, item, { hasRecoveryCode: false }) : item);
        this.setData({ selectedAuthAccountIds: [] });
        this.applyAuthPersonnelFilter(this.data.authSearch);
        showShortToast(batchResult.failures.length ? localeCopy.copy_fe17a0abf0 : localeCopy.copy_4b5b472953,
          batchResult.failures.length ? 'none' : 'success');
      } catch (error) {
        showShortToast(getErrorText(error, localeCopy.copy_8351ecc192));
      } finally {
        if (orgSession.isRequestCurrent(this, batchRequest)) this.setData({ authActionLoadingKey: '' });
      }
    },

    /**
     * 导出本次生成的号码。
     * 号码只展示一次且不允许出现「复制不全」，因此统一导出为表格文件：
     * 每一行是姓名 / 学号 / 认证码（或恢复码），由表格文件保证完整可分发。
     */
    exportAuthIssuedCodes() {
      const rows = this.data.authIssuedCodes || [];
      const texts = issuedCodeTexts(this.data.authIssuedCodeKind);
      if (!rows.length) return showShortToast(texts.emptyText);
      appToast.showActionSheet({
        itemList: [localeCopy.credentialExportFormatExcel, localeCopy.credentialExportFormatCsv],
        success: (res) => {
          this._exportAuthIssuedCodes(res.tapIndex === 0 ? 'excel' : 'csv', rows, texts);
        },
        fail: () => {}
      });
    },

    async _exportAuthIssuedCodes(format, rows, texts) {
      const headers = [
        { key: 'name', label: localeCopy.credentialExportColumnName },
        { key: 'studentId', label: localeCopy.credentialExportColumnStudentId },
        { key: 'code', label: texts.codeLabel }
      ];
      const dataRows = rows.map((item) => ({
        name: item.personName || '',
        studentId: item.studentId || '',
        code: item.code || ''
      }));
      const organizationName = String(this.data.authScopeOrganizationName || '').trim();
      const fileName = organizationName + texts.fileName;
      try {
        if (format === 'csv') {
          await saveAndShareFile(buildCsv(headers, dataRows), fileName, 'csv');
          return;
        }
        const result = await this.callCloud('buildTableFile', {
          format: 'excel',
          headers,
          rows: dataRows,
          sheetName: texts.sheetName
        });
        if (!result || result.status !== 'success' || !result.fileBase64) {
          showShortToast(localeCopy.credentialExportFailed);
          return;
        }
        await saveAndShareFile(result.fileBase64, fileName, result.extension || 'xlsx');
      } catch (error) {
        showShortToast(getErrorText(error, localeCopy.credentialExportFailed));
      }
    },

    closeAuthCodeDialog() {
      this.setData({ showAuthCodeDialog: false, authIssuedCodes: [], authIssuedCodeKind: 'verification' });
    },

    onAuthPolicySwitch(e) {
      if (this.data.authorizationEnforced && !this.data.canEditAuthPolicy) return showActionIssue('forbidden');
      const field = String(e.currentTarget.dataset.field || '');
      if (!field || !this.data.authPolicy) return;
      const authPolicy = Object.assign({}, this.data.authPolicy, { [field]: Boolean(e.detail.value) });
      this.setData({ authPolicy });
    },

    onAuthPolicyValue(e) {
      if (this.data.authorizationEnforced && !this.data.canEditAuthPolicy) return showActionIssue('forbidden');
      const field = String(e.currentTarget.dataset.field || '');
      if (!field || !this.data.authPolicy) return;
      const value = String(e.detail.value || '');
      this.setData({ authPolicy: Object.assign({}, this.data.authPolicy, { [field]: value }) });
    },

    clearAuthPolicyDate(e) {
      if (this.data.authorizationEnforced && !this.data.canEditAuthPolicy) return showActionIssue('forbidden');
      const prefix = String(e.currentTarget.dataset.prefix || '');
      if (!prefix || !this.data.authPolicy) return;
      const authPolicy = Object.assign({}, this.data.authPolicy);
      authPolicy[prefix + 'Date'] = '';
      authPolicy[prefix + 'Time'] = '';
      this.setData({ authPolicy });
    },

    async saveAuthPolicy() {
      if (this.data.authActionLoadingKey) return;
      if (this.data.authorizationEnforced && !this.data.canEditAuthPolicy) return showActionIssue('forbidden');
      const policy = this.data.authPolicy;
      if (!policy) return showActionIssue('unavailable');
      const request = orgSession.beginRequest(this, 'authPolicySave');
      this.setData({ authActionLoadingKey: 'policy-save' });
      try {
        const result = await callFunction({ name: 'admin/auth/policy', data: Object.assign({}, policy, {
          claimStartsAt: combinePolicyDateTime(policy.claimStartsDate, policy.claimStartsTime),
          claimEndsAt: combinePolicyDateTime(policy.claimEndsDate, policy.claimEndsTime)
        }) });
        if (!orgSession.isRequestCurrent(this, request)) return;
        if (result.status !== 'success') throw createResultError(result);
        this.setData({ authPolicy: mapPolicy(result.policy || policy) });
        showShortToast(localeCopy.copy_0aacec2714, 'success');
      } catch (error) {
        if (!orgSession.isRequestCurrent(this, request)) return;
        showShortToast(getErrorText(error, localeCopy.copy_215e3c57da));
      } finally {
        if (orgSession.isRequestCurrent(this, request)) this.setData({ authActionLoadingKey: '' });
      }
    }
  }
});
