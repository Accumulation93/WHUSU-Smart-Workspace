const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const adminRoot = path.resolve(__dirname, '..');
const pageRoot = path.resolve(adminRoot, '../../../workspace/pages/admin');
const pageWxml = fs.readFileSync(path.join(pageRoot, 'admin.wxml'), 'utf8');
assert.match(pageWxml, /<include src="[^"]*adminWorkbenchContent\.wxml"\s*\/>/);
const wxml = pageWxml + fs.readFileSync(path.join(adminRoot, 'adminWorkbenchContent.wxml'), 'utf8');
const directoryControlsWxml = fs.readFileSync(path.join(adminRoot, 'components', 'hrDirectoryControls', 'hrDirectoryControls.wxml'), 'utf8');
const directoryControlsWxss = fs.readFileSync(path.join(adminRoot, 'components', 'hrDirectoryControls', 'hrDirectoryControls.wxss'), 'utf8');
const deletionDialogWxml = fs.readFileSync(path.join(adminRoot, 'components', 'hrPermanentDeletionDialog', 'hrPermanentDeletionDialog.wxml'), 'utf8');
const hrBehavior = fs.readFileSync(path.join(adminRoot, 'modules', 'hrInfoBehavior.js'), 'utf8');
const authBehavior = fs.readFileSync(path.join(adminRoot, 'modules', 'authPersonnelBehavior.js'), 'utf8');
const adminPageJs = fs.readFileSync(path.join(pageRoot, 'admin.js'), 'utf8');
assert.match(adminPageJs, /behaviors: \[require\('(?:\.\.\/){4}utils\/operationEvents'\)\.use\('[^']+'\), adminWorkbenchBehavior\]/);
const adminJs = adminPageJs + fs.readFileSync(path.join(adminRoot, 'adminWorkbenchBehavior.js'), 'utf8');
const pageWxss = fs.readFileSync(path.join(pageRoot, 'admin.wxss'), 'utf8');
assert.match(pageWxss, /@import [^;]*adminWorkbenchStyles\.wxss/);
const adminWxss = pageWxss + fs.readFileSync(path.join(adminRoot, 'adminWorkbenchStyles.wxss'), 'utf8');
const appJs = fs.readFileSync(path.resolve(adminRoot, '../../../../app.js'), 'utf8');
const submissionDetailJs = fs.readFileSync(path.resolve(adminRoot, '../../../audit/pages/submissionDetail/submissionDetail.js'), 'utf8');
const copyAuditJs = fs.readFileSync(path.resolve(adminRoot, '../../../../../scripts/user-visible-copy-audit.js'), 'utf8');
const { buildHrProfileFilterOptions, emptyHrProfileFilters, applyHrProfileFilters } = require('../modules/adminUtils');
const dateTime = require('../../../../../utils/dateTime');

test('通讯录和补充资料目录未加载时，选择器标题保持字符串', () => {
  for (const [name, field] of [['contact-directory', 'pickerTitle'], ['hr-profile-migration-dialog', 'copy.selectMembers']]) {
    const markup = fs.readFileSync(path.resolve(adminRoot, '../../../../components', name, name + '.wxml'), 'utf8');
    assert.ok(markup.includes(`title="{{${field} || ''}}"`));
  }
});

test('管理端首次渲染时评优选择器的名额提示已是字符串', () => {
  assert.ok(wxml.includes('context-text="{{designationPickerQuota}}"'));
  assert.match(adminJs, /designationPickerQuota:\s*''/);
});

test('评分页仅有姓名时，评分人、被评分人和吸顶栏的人员链接为空缺编号传空字符串', () => {
  const score = fs.readFileSync(path.resolve(adminRoot, '../score/score.wxml'), 'utf8');
  for (const [role, count] of [['scorer', 1], ['target', 2]]) {
    assert.equal(score.split(`person-id="{{${role}.personId || ''}}"`).length - 1, count);
    assert.equal(score.split(`assignment-id="{{${role}.assignmentId || ''}}"`).length - 1, count);
  }
});

test('岗位编辑器不再展示或提交自由文本岗位名称', () => {
  assert.doesNotMatch(wxml, /membershipAssignmentForm\.title|data-field="title"|assignmentItem\.title/);
  const saveStart = hrBehavior.indexOf("callCloud('saveMembershipAssignment'");
  const saveCall = hrBehavior.slice(saveStart, hrBehavior.indexOf('\n        });', saveStart));
  assert.doesNotMatch(saveCall, /\.\.\.form|title\s*:/);
});

test('人事详情与导出都能看到补充资料最后一次提交与当前状态', () => {
  assert.match(wxml, /detailHrAuditStatusText/);
});

test('字段填写说明：编辑器可填写，成员详情与模板预览同一份展示', () => {
  const editorRoot = path.join(adminRoot, 'components', 'hrTemplateEditor');
  const editorWxml = fs.readFileSync(path.join(editorRoot, 'hrTemplateEditor.wxml'), 'utf8');
  const editorWxss = fs.readFileSync(path.join(editorRoot, 'hrTemplateEditor.wxss'), 'utf8');
  assert.match(editorWxml, /data-field="hint"/, '模板编辑器字段里必须有填写说明输入框');
  assert.match(editorWxml, /maxlength="200"/, '填写说明上限 200 字');
  assert.match(editorWxml, /hrTemplateCopy\.fieldHintLabel/);
  assert.match(editorWxml, /hrTemplateCopy\.fieldHintPlaceholder/);
  // 成员详情与模板快照保留三行预览，展开后不由外层再次截断。
  const hintNotes = (wxml.match(/class="hr-field-hint-note"/g) || []).length;
  assert.ok(hintNotes >= 2, '成员详情与模板预览都要显示填写说明');
  assert.equal((wxml.match(/<field-note text="\{\{item\.hint\}\}"/g) || []).length, 2);
  assert.doesNotMatch(adminWxss, /\.hr-field-hint-note\s*\{[^}]*(?:line-clamp|overflow:\s*hidden)/);
  // 说明随字段流转：详情字段映射与保存载荷都必须带上。
  assert.match(hrBehavior, /hint: String\(f\.hint \|\| ''\)/);
  assert.match(hrBehavior, /hint: String\(item\.hint \|\| ''\)\.trim\(\)/);
  assert.match(editorWxss, /\.hr-template-hint-textarea\s*\{/);
});

test('人事详情与导出都能看到补充资料最后一次提交与当前状态', () => {
  assert.match(wxml, /detailHrSelfSubmittedText/, '人事详情必须展示本人提交时间');
  assert.match(wxml, /detailHrMaintainedText/, '人事详情必须展示管理员维护时间与维护人');
  assert.match(wxml, /detailHrLastChangedText/, '人事详情必须为历史数据展示资料最后变更时间');
  assert.match(wxml, /detailHrAuditStatusText/, '人事详情必须展示当前状态');
  assert.match(hrBehavior, /detailHrSelfSubmittedText: formatDetailTime\(result\.selfSubmittedAt/);
  assert.match(hrBehavior, /detailHrMaintainedText: \[/, '管理员维护必须同时给出时间与维护人');
  assert.match(hrBehavior, /selfSubmittedAtText: formatListTime\(item\.selfSubmittedAt/);
  assert.match(hrBehavior, /maintainedAtText: formatListTime\(item\.maintainedAt/);
  assert.match(hrBehavior, /key: 'selfSubmittedAt', label: personnelSwitchCopy\.hrProfileSelfSubmittedAt/);
  assert.match(hrBehavior, /key: 'maintainedBy', label: personnelSwitchCopy\.hrProfileMaintainedBy/);
  assert.match(hrBehavior, /key: 'lastChangedAt', label: personnelSwitchCopy\.hrProfileLastChangedAt/);
  assert.match(hrBehavior, /source: 'auditStatus'/);
});

test('成员账号控件按行使用各自权限，缺少细分资料时兼容旧权限', () => {
  assert.doesNotMatch(wxml, /wx:if="\{\{canRecoverAccounts && detailHrGovernance/);
  assert.match(wxml, /detailHrGovernance\.accountOperations\.freeze : canGlobalAccountManage/);
  assert.match(wxml, /wx:if="\{\{detailHrGovernance\.canIssueRecovery\}\}"[^>]*catchtap="issueHrMemberRecoveryCode"/);
  assert.match(wxml, /wx:if="\{\{detailHrGovernance\.canUnbindWechat\}\}"[^>]*catchtap="requestHrWechatUnbind"/);
  assert.match(authBehavior, /async toggleAuthAccountFrozen\(e\) \{\s+if \(!this\.canOperateHrAccount\('freeze'\)\) return showActionIssue\('forbidden'\);/);
  assert.match(hrBehavior, /async unbindHrWechat\(e\) \{\s+if \(!this\.canOperateHrAccount\('unbindWechat'\)\) return showActionIssue\('forbidden'\);/);
});

test('无账号成员可初始化口令且保存表单使用标准详情按钮规格', () => {
  assert.match(hrBehavior, /!isFormer && this\.canLoadHrAccountSecurity\(governance\)/);
  assert.match(authBehavior, /canLoadHrAccountSecurity\(row\) \{\s+if \(!row \|\| !row\.personId\) return false;/);
  assert.match(authBehavior, /canLoadHrAccountSecurity\(row\)[\s\S]*?operations \? \[[^\]]*'resetPassphrase'/);
  const formStart = wxml.indexOf('class="hr-account-security-form"');
  const formEnd = wxml.indexOf('<view class="hr-account-devices"', formStart);
  assert.ok(formStart >= 0 && formEnd > formStart);
  const form = wxml.slice(formStart, formEnd);
  assert.match(form, /button-row ui-action-pair hr-account-security-form-actions/);
  assert.match(form, /localeCopy\.savePassphrase/);
  assert.doesNotMatch(form, /compact-action/);
  assert.match(authBehavior, /authMemberConfirmMessage: reset \? governanceCopy\.resetPassphraseConfirmation : governanceCopy\.setPassphraseConfirmation/);
  assert.match(authBehavior, /'detailHrSecurity\.accountExists': true/);
  assert.match(authBehavior, /rowPatch: \{ accountId: String\(result\.accountId/);
  assert.match(wxml, /auth-member-confirm-dialog[\s\S]*?button-row ui-action-pair ui-dialog-footer[\s\S]*?confirmAuthMemberAction/);
  const appStyles = fs.readFileSync(path.resolve(adminRoot, '../../../../app.wxss'), 'utf8');
  assert.match(appStyles, /\.button-row\.ui-action-pair\s*\{[^}]*grid-template-columns: repeat\(2, minmax\(0, 1fr\)\)/);
  assert.match(appStyles, /\.button-row\.ui-action-pair > button\.danger-btn\s*\{[^}]*box-sizing: border-box;[^}]*width: 100%;[^}]*min-width: 0;[^}]*max-width: 100%;/);
});

test('认证码和恢复码撤销冻结目标并统一经过受控确认', () => {
  assert.match(wxml, /wx:if="\{\{authMemberConfirmVisible\}\}"/);
  assert.match(authBehavior, /function freezeCredentialTargets\(rows\)/);
  assert.match(authBehavior, /_authMemberConfirmPayload = Object\.freeze\(\{/);
  assert.match(authBehavior, /revokeHrMemberVerificationCode\(e\) \{\s+if \(!this\.data\.canVerifyIdentity\) return showActionIssue\('forbidden'\);/);
  assert.match(authBehavior, /revokeSelectedHrVerificationCodes\(\) \{\s+if \(!this\.data\.canVerifyIdentity\) return showActionIssue\('forbidden'\);/);
  assert.match(authBehavior, /revokeHrMemberRecoveryCode\(e\) \{\s+if \(!this\.canOperateHrAccount\('manageRecoveryCode'\)\) return showActionIssue\('forbidden'\);/);
  assert.match(authBehavior, /revokeSelectedHrRecoveryCodes\(\) \{\s+if \(!this\.data\.canGlobalAccountManage\) return showActionIssue\('forbidden'\);/);
  assert.match(authBehavior, /_openCredentialRevokeConfirm\('verification', \[row\], false\)/);
  assert.match(authBehavior, /_openCredentialRevokeConfirm\('verification', rows, true\)/);
  assert.match(authBehavior, /_openCredentialRevokeConfirm\('recovery', \[row\], false\)/);
  assert.match(authBehavior, /_openCredentialRevokeConfirm\('recovery', rows, true\)/);
  assert.match(authBehavior, /closeAuthMemberConfirm\(\) \{[\s\S]*this\._authMemberConfirmPayload = null;/);
  assert.match(authBehavior, /const allowed = action === 'verification-code-revoke' \? this\.data\.canVerifyIdentity[\s\S]*?if \(!allowed\) return showActionIssue\('forbidden'\)/);
  assert.match(authBehavior, /action === 'recovery-code-revoke'[\s\S]*?payload\.isBatch \? this\.data\.canGlobalAccountManage : this\.canOperateHrAccount\('manageRecoveryCode'\)/);
  assert.match(authBehavior, /async _revokeHrVerificationTargets\(targets, isBatch\) \{\s+if \(!this\.data\.canVerifyIdentity/);
  assert.match(authBehavior, /async _revokeHrRecoveryTargets\(targets, isBatch\) \{\s+if \(!\(isBatch \? this\.data\.canGlobalAccountManage : this\.canOperateHrAccount\('manageRecoveryCode'\)\)/);
  const openStart = authBehavior.indexOf('_openCredentialRevokeConfirm(kind, rows, isBatch)');
  const executeStart = authBehavior.indexOf('async _revokeHrVerificationTargets', openStart);
  const closeStart = authBehavior.indexOf('closeAuthMemberConfirm()');
  const confirmStart = authBehavior.indexOf('confirmAuthMemberAction()', closeStart);
  assert.doesNotMatch(authBehavior.slice(openStart, executeStart), /callFunction|runBatchedAuthAction/);
  assert.doesNotMatch(authBehavior.slice(closeStart, confirmStart), /callFunction|runBatchedAuthAction/);
});

test('姓名和学号仅由全局账号治理者通过受控纠错修改', () => {
  assert.match(wxml, /disabled="\{\{!canGlobalAccountManage \|\| detailHrReadOnly \|\| savingDetailHr\}\}" data-field="_name"/);
  assert.match(wxml, /disabled="\{\{!canGlobalAccountManage \|\| detailHrReadOnly \|\| savingDetailHr\}\}" data-field="_studentId"/);
  assert.match(hrBehavior, /onDetailBasicFieldInput\(e\) \{\s+if \(!this\.data\.canGlobalAccountManage \|\| this\.data\.detailHrReadOnly\) return showActionIssue\('forbidden'\);/);
  assert.match(hrBehavior, /if \(personnelViewModel\.hasBasicIdentityChange[^{]+\{\s*if \(!this\.data\.canGlobalAccountManage\) return showActionIssue\('forbidden'\);[\s\S]*?previewPersonIdentityCorrection/);
});

test('自然人合并前先保存本次补充资料且失败时中止合并', () => {
  const helperStart = hrBehavior.indexOf('async _saveCorrectionProfileBeforeMerge(preview)');
  const mergeStart = hrBehavior.indexOf('if (preview.mergeRequired)', helperStart);
  const mergeCall = hrBehavior.indexOf("callCloud('mergePersons'", mergeStart);
  assert.ok(helperStart >= 0);
  assert.match(hrBehavior.slice(helperStart, mergeStart), /callCloud\('saveHrPersonFull'/);
  assert.match(hrBehavior.slice(helperStart, mergeStart), /preview && preview\.current/);
  assert.ok(hrBehavior.indexOf('await this._saveCorrectionProfileBeforeMerge(preview)', mergeStart) < mergeCall);
  assert.match(hrBehavior.slice(mergeStart, mergeCall), /if \(!profileSaved\) return;/);
});

test('资料驳回必须通过受控原因弹窗提交非空原因', () => {
  assert.match(wxml, /profileRejectVisible/);
  assert.match(wxml, /bindinput="onProfileRejectReasonInput"/);
  assert.match(hrBehavior, /const reason = String\(this\.data\.profileRejectReason \|\| ''\)\.trim\(\);/);
  assert.match(hrBehavior, /action: 'reject', reason/);
  assert.match(hrBehavior, /profileRejectHrId/);
  assert.match(hrBehavior, /\{ hrId, studentId, action: 'reject', reason \}/);
});

test('资料审核与账号状态使用稳定的人事事实源', () => {
  assert.match(hrBehavior, /\{ hrId, studentId, action: 'approve' \}/);
  assert.match(authBehavior, /auth.status === 'verified'/);
  assert.doesNotMatch(authBehavior, /else if \(bindStatus ===/);
});

test('离任成员并入成员资料目录且详情只读并可重新加入', () => {
  assert.doesNotMatch(wxml, /data-mode="former"/);
  assert.doesNotMatch(hrBehavior, /callCloud\('listFormerHrMembers'/);
  assert.match(wxml, /item\.membershipStatusText/);
  assert.match(wxml, /detailHrReadOnly/);
  assert.match(wxml, /catchtap="reactivateHrMembership"/);
  assert.match(hrBehavior, /callCloud\('reactivateHrMembership'/);
});

test('成员目录筛选位于语义控制卡并提供字段搜索、多选筛选和排序', () => {
  assert.match(wxml, /<hr-directory-controls/);
  assert.match(directoryControlsWxml, /section-control-card[^\n]*hr-directory-control-card/);
  assert.match(directoryControlsWxml, /bindchange="emitSearchFieldChange"/);
  assert.match(directoryControlsWxml, /bindchange="emitFilterGroupChange"/);
  assert.match(directoryControlsWxml, /bindchange="emitSortChange"/);
  assert.match(directoryControlsWxml, /class="hr-member-tools"/);
  assert.doesNotMatch(wxml, /class="hr-member-tools"/);
});

test('成员目录的搜索和筛选在组件内自带布局，不能依赖嵌入工作台的外层样式', () => {
  assert.ok(directoryControlsWxml.includes('class="hr-directory-query-grid ui-inline-field-row"'));
  assert.match(directoryControlsWxss, /\.hr-directory-query-grid\.ui-inline-field-row\s*\{[^}]*display:\s*grid;[^}]*grid-template-columns:\s*minmax\(0, 1fr\)[^}]*align-items:\s*stretch;/);
  assert.match(directoryControlsWxss, /\.hr-directory-query-grid > \.field-label\s*\{[^}]*grid-column:\s*1 \/ -1;/);
  assert.match(directoryControlsWxss, /\.hr-directory-query-grid > \.ui-list-filter-search,\s*\.hr-directory-query-grid > \.hr-advanced-filter-toggle\s*\{[^}]*height:\s*auto;[^}]*min-height:\s*var\(--ui-inline-control-height\);[^}]*margin:\s*0;/);
  assert.match(directoryControlsWxss, /@media \(min-width: 520px\)[^{]*\{[^}]*\.hr-directory-query-grid\.ui-inline-field-row[^}]*minmax\(0, 168px\)/);
  assert.doesNotMatch(adminWxss, /\.hr-directory-query-grid/);
  assert.match(directoryControlsWxss, /\.hr-directory-query-grid > \.hr-advanced-filter-toggle\s*\{[^}]*min-width:\s*0;/);
  assert.ok(directoryControlsWxml.includes('class="hr-active-filter-details"'));
  assert.ok(directoryControlsWxml.includes('data-category="{{item.category}}" data-value="{{item.value}}" catchtap="emitClearChip"'));
  assert.match(directoryControlsWxss, /\.hr-active-filter-details\s*\{[^}]*flex-wrap:\s*wrap;[^}]*min-width:\s*0;/);
  assert.match(directoryControlsWxss, /\.hr-active-filter-details > \.ui-role-tag-department\s*\{[^}]*white-space:\s*normal;/);
  assert.match(directoryControlsWxss, /\.hr-active-filter-remove\s*\{[^}]*flex:\s*none;[^}]*min-width:\s*var\(--ui-compact-height\);/);
});

test('成员搜索框和列表绑定同一关键词，切换组织时一并清空，不留旧输入计时器', () => {
  assert.ok(directoryControlsWxml.includes('bindinput="emitKeywordInput" value="{{keyword}}"'));
  assert.ok(wxml.includes('keyword="{{hrProfileFilters.keyword}}"'));
  assert.ok(wxml.includes('bindkeywordinput="onHrProfileKeywordInput"'));
  assert.match(adminJs, /if \(organizationChanged\) \{[\s\S]*?hrProfileFilters: emptyHrProfileFilters\(\)/);
  assert.doesNotMatch(adminJs + hrBehavior + wxml, /_hrInfoKeywordInput|_hrInfoKeywordTimer/);
});

test('成员详情异步请求必须以请求序号和当前成员双重隔离', () => {
  assert.match(hrBehavior, /const detailRequestId = Number\(this\._hrPersonDetailRequestId \|\| 0\) \+ 1;/);
  assert.match(hrBehavior, /this\._hrPersonDetailRequestId !== detailRequestId/);
  assert.match(hrBehavior, /String\(this\.data\.detailHrId \|\| ''\) !== hrId/);
  assert.match(hrBehavior, /async loadPersonIdentities\(hrId, detailRequestId\)/);
  assert.match(authBehavior, /async loadDetailHrSecurity\(personId, detailRequestId\)/);
  assert.match(authBehavior, /orgSession\.isRequestCurrent\(this, request\)[\s\S]*=== expectedRequestId[\s\S]*\(this\.data\.detailHrGovernance \|\| \{\}\)\.personId \|\| ''\) === expectedPersonId/);
});

test('永久删除必须经过引用预检且彻底删除要求学号确认', () => {
  assert.match(wxml, /data-scope="membership"[\s\S]*catchtap="previewPermanentHrDeletion"/);
  assert.match(wxml, /wx:if="\{\{isSuperAdmin\}\}" data-scope="person"/);
  assert.match(wxml, /<hr-permanent-deletion-dialog/);
  assert.match(wxml, /blockers="\{\{hrPermanentDeletionBlockers\}\}"/);
  assert.match(wxml, /cleanup="\{\{hrPermanentDeletionCleanup\}\}"/);
  assert.match(wxml, /cleanup-accepted="\{\{hrPermanentDeletionCleanupAccepted\}\}"/);
  assert.match(wxml, /result="\{\{hrPermanentDeletionResult\}\}"/);
  assert.match(wxml, /confirmation="\{\{hrPermanentDeletionConfirmation\}\}"/);
  assert.match(deletionDialogWxml, /preview\.eligible/);
  assert.match(deletionDialogWxml, /preview\.organizations/);
  assert.match(deletionDialogWxml, /bindchange="emitCleanupAcceptance"/);
  assert.match(deletionDialogWxml, /cleanup\.length && !cleanupAccepted/);
  assert.match(deletionDialogWxml, /result\.affectedRules/);
  assert.match(hrBehavior, /callCloud\('previewHrMemberDeletion'/);
  assert.match(hrBehavior, /scope === 'person' \? 'deletePersonPermanently' : 'deleteHrMembershipPermanently'/);
  assert.match(hrBehavior, /expectedVersion: preview\.version/);
  assert.match(hrBehavior, /clientRequestId: this\._hrPermanentDeletionClientRequestId/);
  assert.match(hrBehavior, /this\._hrPermanentDeletionClientRequestId = createPermanentDeletionClientRequestId\(\)/);
  assert.match(hrBehavior, /closePermanentHrDeletion\(\)[\s\S]*this\._hrPermanentDeletionClientRequestId = ''/);
  assert.match(hrBehavior, /acceptCleanup: !cleanupRequired \|\| this\.data\.hrPermanentDeletionCleanupAccepted/);
  assert.match(hrBehavior, /result\.result && typeof result\.result === 'object'/);
  assert.match(hrBehavior, /deletionResult\.cleanupCounts/);
  assert.match(hrBehavior, /deletionResult\.affectedRules/);
  assert.match(hrBehavior, /deletionResult\.disabledRules/);
  assert.match(hrBehavior, /resetHrProfileFilters\(\) \{\s+const nextFilters = emptyHrProfileFilters\(\);/);
  assert.match(wxml, /assignmentItem\.historical[\s\S]*localeCopy\.hrHistoricalPosition/);
});

test('列表与详情时间使用共享精度且全局复核状态不污染具体记录', async t => {
  assert.match(
    submissionDetailJs,
    /signedAtText: formatAuditDetailTime\(item\.signedAt, item\.signedAtReviewStatus\)/
  );
  assert.match(
    authBehavior,
    /lastSeenText: item\.lastSeenAt\s*\? formatAuditDetailTime\(item\.lastSeenAt, item\.lastSeenAtReviewStatus\)/
  );

  const prior = dateTime.getSystemTimezoneConfig();
  t.after(() => dateTime.setSystemTimezoneConfig(prior.offset, prior.version, prior.reviewRequired, prior.reviewVersion));
  dateTime.setSystemTimezoneConfig(8, 'test-version', true, 'review-version');
  const utcSample = new Date(Date.UTC(2026, 7, 23, 11, 10, 16)).toISOString();
  assert.equal(dateTime.formatListTime(utcSample), '2026-08-23 19:10');
  assert.match(
    dateTime.formatListTime(utcSample, { reviewStatus: 'review_required' }),
    /时间待核对/
  );

  const session = require('../../../../../utils/orgSession');
  t.mock.method(session, 'getSnapshot', () => ({}));
  t.mock.method(session, 'isCurrent', () => true);
  const listTime = t.mock.method(dateTime, 'formatListTime');
  const detailTime = t.mock.method(dateTime, 'formatDetailTime');
  const { target, targetRecordRows, recordDetail } = require('../../../../../../scripts/scoring-result-detail-test').fixture();
  const oldBehavior = global.Behavior;
  global.Behavior = definition => definition;
  let methods;
  try {
    methods = require('../modules/resultBehavior').methods;
  } finally {
    if (oldBehavior === undefined) delete global.Behavior;
    else global.Behavior = oldBehavior;
  }
  const records = targetRecordRows.slice(0, 2);
  records[0].submittedAtReviewStatus = 'review_required';
  const page = {
    ...methods,
    data: { currentActivityId: 'a', systemConfig: { timezone: 8 } },
    setData(patch) { Object.assign(this.data, patch); },
    async callCloud(name, params) {
      assert.equal(name, 'getScoreResults');
      if (params.dataType === 'targetRecords') return { status: 'success', targetRecordRows: records };
      assert.equal(params.dataType, 'recordDetail');
      return { status: 'success', recordDetail: { ...recordDetail, recordId: params.recordId, submittedAt: utcSample,
        submittedAtReviewStatus: params.recordId === records[1].recordId ? 'review_required' : '' } };
    }
  };
  const label = ' · ' + require('../../../../../locales/zh-CN/time').historicalTimezoneReviewRequired;
  await page.loadTargetScoreRecords(target.id, target);
  assert.deepEqual(page.data.targetRecordRows.map(row => row.submittedAtText), ['2026-12-01 10:41' + label, '2026-12-01 10:41']);
  assert.equal(listTime.mock.callCount(), 2);
  for (const row of records) {
    await page.openScoreRecordDetail({ currentTarget: { dataset: row } });
    assert.equal(page.data.recordDetail.submittedAtText, '2026-08-23 19:10' + (row === records[1] ? label : ''));
    page.closeScoreRecordDetail();
  }
  assert.equal(detailTime.mock.callCount(), 2);
});

test('系统时区变化会刷新真实当前页而不是遍历空钩子', () => {
  assert.match(appJs, /const page = pages\.length \? pages\[pages\.length - 1\] : null;/);
  assert.match(appJs, /else if \(typeof page\.onShow === 'function'\)/);
  assert.match(adminJs, /onSystemTimezoneChanged\(\) \{[\s\S]*_refreshActiveOrganizationTab\(this\.data\.activeTab\)/);
  assert.match(submissionDetailJs, /onSystemTimezoneChanged\(\) \{[\s\S]*return this\.loadDetail\(\)/);
});

test('认证治理降级目录可进入详情并构造完整岗位元组', () => {
  assert.match(hrBehavior, /function buildGovernanceAssignments\(item\)/);
  assert.match(hrBehavior, /item\.assignments\.filter\(\(assignment\) => assignment && assignment\.assignmentId\)/);
  assert.doesNotMatch(hrBehavior, /legacy-department:|legacy-identity:|legacy-work-group:/);
  assert.match(authBehavior, /auth\.hasActiveBinding \? 'bound' : 'unbound'/);
  assert.match(authBehavior, /wxBindStatus: bindStatus/);
  assert.match(hrBehavior, /canOpenGovernanceDetail = this\.data\.canReadAuthGovernance/);
  assert.match(hrBehavior, /if \(!hrId\) return showActionIssue\('changed'\);\s+if \(!this\.data\.canBrowseHrInfo && !canOpenGovernanceDetail\) return showActionIssue\('forbidden'\);/);
  assert.match(wxml, /canBrowseHrInfo \|\| canReadAuthGovernance/);
  const governanceMatch = adminJs.match(/const canReadAuthGovernance = allowed\(([^)]+)\)/);
  assert.match(adminJs, /const canUseHrProfiles = canReadAuthGovernance \|\|/);
  assert.match(adminJs, /needsHrDirectory && !canBrowseHr && canReadAuthGovernance\) \{\s+await this\.loadHrGovernanceDirectory/);
  assert.match(wxml, /detailHrSecurity\.passphraseSet \? detailResetPassphraseText : localeCopy\.copy_4a52a9d301/);
  assert.ok(governanceMatch);
  const readGovernance = governanceMatch[1];
  for (const key of ['auth.identity.verify', 'auth.accounts.recover', 'auth.accounts.global_manage', 'auth.identity.read',
    'auth.recovery.read', 'auth.recovery.update', 'auth.accounts.read', 'auth.accounts.update', 'auth.accounts.freeze',
    'auth.accounts.unbindWechat', 'auth.accounts.resetPassphrase', 'auth.accounts.revokePassphrase',
    'auth.accounts.revokeSession', 'auth.accounts.manageRecoveryCode', 'auth.accounts.approveRecovery']) {
    assert.ok(readGovernance.includes("'" + key + "'"), key);
  }
  assert.match(adminJs, /else if \(this\.data\.canReadAuthGovernance\)/);
});

test('历史资料字段已作废，详情只保留资料审核历史', () => {
  assert.doesNotMatch(wxml, /detailHrHistoricalFields|hrHistoricalProfileFields/);
  assert.match(hrBehavior, /detailHrHistoricalFields: \[\]/);
  assert.match(hrBehavior, /buildProfileReviewHistory\(result\.reviewHistory\)/);
  assert.match(wxml, /detailHrReviewHistory\.length[\s\S]*hrProfileReviewHistory/);
});

test('数字型 placeholder 必须通过 locale，审计器可识别回归', () => {
  assert.match(copyAuditJs, /numeric-placeholder-must-use-locale/);
  assert.match(copyAuditJs, /fragment\.attribute === 'placeholder' && \/\\d\//);
  assert.doesNotMatch(wxml, /placeholder=["'](?:0|1|10|100|0\.5|00:00|23:59)["']/);
});

test('离任详情岗位与管理员操作在模板和方法层均只读', () => {
  assert.match(wxml, /!detailHrReadOnly && orgItem\.canEditAssignments/);
  assert.match(wxml, /!detailHrReadOnly && orgItem\.canAddAdmin/);
  assert.match(wxml, /!detailHrReadOnly && orgItem\.canEditAdmins/);
  ['startCreateMembershipAssignment', 'editMembershipAssignment', 'saveMembershipAssignment',
    'deleteMembershipAssignment', 'addPersonAdminIdentity', 'addPersonSuperAdmin',
    'removePersonAdminIdentity', 'confirmIdentityAction'].forEach((methodName) => {
    const methodStart = hrBehavior.indexOf(methodName + '(');
    assert.ok(methodStart >= 0, methodName);
    assert.match(hrBehavior.slice(methodStart, methodStart + 220), /detailHrReadOnly/);
  });
});

test('永久删除预检冻结目标并以请求序号隔离迟到响应', () => {
  assert.match(wxml, /disabled="\{\{hrPermanentDeletionLoading\}\}"[\s\S]*catchtap="previewPermanentHrDeletion"/);
  assert.match(hrBehavior, /const requestSeq = Number\(this\._hrPermanentDeletionPreviewSeq \|\| 0\) \+ 1;/);
  assert.match(hrBehavior, /this\._hrPermanentDeletionPreviewSeq !== requestSeq/);
  assert.match(hrBehavior, /hrPermanentDeletionTarget: target/);
  assert.match(hrBehavior, /const target = this\.data\.hrPermanentDeletionTarget;/);
  assert.match(hrBehavior, /hrId: target\.hrId[\s\S]*personId: target\.personId[\s\S]*organizationId: target\.organizationId/);
});

test('重新加入使用可禁用按钮并在行为层阻止重复提交', () => {
  assert.match(wxml, /<button class="secondary-btn compact-action hr-action-chip[\s\S]*disabled="\{\{reactivatingHrId\}\}"[\s\S]*catchtap="reactivateHrMembership"/);
  assert.match(hrBehavior, /if \(this\.data\.reactivatingHrId\) return;\s+if \(!this\.data\.canManageHrPeople\) return showActionIssue\('forbidden'\);\s+if \(!hrId\) return showActionIssue\('changed'\);/);
});

test('岗位筛选使用字典 ID 且同名职能组按部门区分', () => {
  const rows = [{
    assignments: [
      { departmentId: 'department-a', department: '甲部门', identityCategoryId: 'identity-a', identityCategoryName: '成员', workGroupId: 'group-a', workGroup: '项目组' },
      { departmentId: 'department-b', department: '乙部门', identityCategoryId: 'identity-a', identityCategoryName: '成员', workGroupId: 'group-b', workGroup: '项目组' }
    ],
    membershipStatus: 'active', assignmentCount: 2, auditStatus: 'none', accountState: 'unbound', wxBindStatus: 'unbound'
  }];
  const options = buildHrProfileFilterOptions(rows);
  assert.deepEqual(options.workGroups.map((item) => item.value).sort(), ['group-a', 'group-b']);
  assert.deepEqual(options.workGroups.map(item => item.label), ['项目组', '项目组']);
  assert.deepEqual(options.workGroups.map(item => item.departmentName).sort(), ['甲部门', '乙部门'].sort());
  const filters = emptyHrProfileFilters();
  filters.departments = ['department-a'];
  filters.workGroups = ['group-b'];
  assert.equal(applyHrProfileFilters(rows, filters).length, 0);
  filters.workGroups = ['group-a'];
  assert.equal(applyHrProfileFilters(rows, filters).length, 1);
});

test('成员姓名、任职性质和岗位标题可在卡片内换行，长词不会盖住账号状态', () => {
  const rules = Array.from(adminWxss.matchAll(/([^{}]+)\{([^{}]*)\}/g));
  for (const selector of ['.hr-member-name', '.assignment-kind-label', '.assignment-card-title']) {
    const style = rules.filter(rule => rule[1].split(',').some(item => item.trim() === selector))
      .map(rule => rule[2]).join('\n');
    assert.match(style, /max-width:\s*100%/, selector);
    assert.match(style, /overflow-wrap:\s*anywhere/, selector);
    assert.match(style, /box-sizing:\s*border-box/, selector);
  }
});

test('手机账号长按钮最多两列', () => {
  const columns = [];
  for (const media of adminWxss.matchAll(/@media\s*\(max-width:\s*519px\)\s*\{((?:[^{}]|\{[^{}]*\})*)\}/g)) {
    for (const rule of media[1].matchAll(/\.hr-account-actions\s*\{([^{}]*)\}/g)) {
      for (const value of rule[1].matchAll(/grid-template-columns:\s*([^;]+)/g)) columns.push(value[1].trim());
    }
  }
  assert.ok(columns.length > 0);
  for (const value of columns) assert.equal(value, 'repeat(2, minmax(0, 1fr))');
});
