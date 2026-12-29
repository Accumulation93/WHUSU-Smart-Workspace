'use strict';

const assert = require('node:assert/strict');
const express = require('express');

module.exports = async function accountGovernanceAuthorizationCases(db) {
  process.env.WECHAT_APPID = process.env.WECHAT_APPID || 'isolated-governance-test';
  process.env.WECHAT_SECRET = process.env.WECHAT_SECRET || 'isolated-test-not-a-real-secret';
  // 同一账号用普通岗位权限处理组织业务，用超级管理员身份处理专属系统设置。
  await db.query(`INSERT INTO departments(id,name,org_id) VALUES ('governance-dept','部门','admin-auth');
    INSERT INTO identities(id,name,org_id) VALUES ('governance-identity','成员','admin-auth');
    INSERT IGNORE INTO assignment_natures(id,org_id,name) VALUES ('staff','admin-auth','本会岗位');
    INSERT INTO identity_nature_links(org_id,identity_id,nature_id) VALUES ('admin-auth','governance-identity','staff');
    INSERT INTO organization_memberships(id,person_id,org_id,legacy_hr_id) VALUES ('governance-member','admin-actor','admin-auth','governance-actor-hr');
    INSERT INTO membership_assignments(id,membership_id,org_id,assignment_kind,department_id,identity_id)
      VALUES ('governance-assignment','governance-member','admin-auth','staff','governance-dept','governance-identity');
    INSERT INTO auth_sessions(id,account_id,openid_hash,context_id,context_type,context_subject_id,organization_id,role,token_version,expires_at)
      VALUES ('governance-session','admin-account','','governance-context','assignment','governance-assignment','admin-auth','user',1,UTC_TIMESTAMP()+INTERVAL 1 DAY)`);
  const policy = { id: 'admin-policy', organizationId: 'admin-auth', effect: 'allow', enabled: true, subjects: [{ kind: 'assignments', ids: ['governance-assignment'] }],
    capabilities: ['auth.identity.read', 'auth.identity.verify', 'auth.policy.read'],
    scopes: [{ kind: 'organization' }], fields: null };
  await db.query('UPDATE authorization_rules SET policy_json=? WHERE id=?', [JSON.stringify(policy), 'admin-policy']);
  await db.query(`INSERT INTO hr_info(id,name,student_id,org_id) VALUES ('governance-other-hr','新增管理身份','ADMIN-B','other');
    INSERT INTO organization_memberships(id,person_id,org_id,legacy_hr_id) VALUES ('governance-other','admin-target','other','governance-other-hr');
    INSERT INTO identity_claim_requests(id,person_id,requested_org_id,openid_hash,expires_at) VALUES
      ('governance-claim','admin-target','admin-auth','',UTC_TIMESTAMP()+INTERVAL 1 DAY),
      ('governance-other-claim','admin-target','other','',UTC_TIMESTAMP()+INTERVAL 1 DAY)`);
  const app = express(); app.use(express.json());
  let selectedRole = 'user';
  const { authMiddleware } = require('../../src/middleware/auth');
  app.use((req, res, next) => {
    req.logger = { error: (...args) => console.error(...args) };
    if (req.path.startsWith('/api/auth/')) return authMiddleware(req, res, next);
    req.authAccount = { id: 'admin-account', personId: 'admin-actor' };
    req.authSession = { id: selectedRole === 'admin' ? 'admin-session' : 'governance-session' };
    req.authContext = selectedRole === 'admin'
      ? { personId: 'admin-actor', contextId: 'admin-context', organizationId: 'admin-auth', role: 'admin',
        adminGrantId: 'admin-grant', adminLevel: 'super_admin' }
      : { personId: 'admin-actor', contextId: 'governance-context', organizationId: 'admin-auth', role: 'user',
        assignmentId: 'governance-assignment' };
    next();
  });
  app.use('/api', require('../../src/middleware/adminPermission').adminPermissionMiddleware);
  app.use('/api', require('../../src/core/routes/unifiedAuth'));
  app.use('/api', require('../../src/core/routes/hr'));
  const listener = await new Promise(resolve => { const server = app.listen(0, '127.0.0.1', () => resolve(server)); });
  async function call(name, body) {
    const path = ['listHrGovernance', 'unbindHrWechat'].includes(name) ? name : 'admin/auth/' + name;
    const response = await fetch('http://127.0.0.1:' + listener.address().port + '/api/' + path, {
      method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body)
    });
    return { code: response.status, data: await response.json() };
  }
  async function login(passphrase) {
    const response = await fetch('http://127.0.0.1:' + listener.address().port + '/api/auth/password/session', {
      method: 'POST', headers: { 'content-type': 'application/json', 'X-Response-Format': 'codes-v1' },
      body: JSON.stringify({ studentId: 'ADMIN-B', passphrase, identityModel: 'unified', requestBindingOffer: true })
    });
    return response.json();
  }
  async function readOwnSecurity(token) {
    const response = await fetch('http://127.0.0.1:' + listener.address().port + '/api/auth/security', {
      method: 'POST', headers: { Authorization: 'Bearer ' + token }
    });
    assert.equal(response.status, 200);
    const data = await response.json();
    assert.equal(data.status, 'success');
    assert.ok(data.sessions.some(session => session.current));
  }
  try {
    const listed = await call('claims', { action: 'list' });
    assert.equal(listed.code, 200, JSON.stringify(listed));
    assert.deepEqual(listed.data.list.map(row => row.claimId || row.id), ['governance-claim']);
    assert.equal((await call('claims', { action: 'list', organizationId: 'other' })).code, 403);
    assert.equal((await call('claims', { action: 'issue_code', claimId: 'governance-other-claim' })).code, 403);
    const issued = await call('claims', { action: 'issue_code', claimId: 'governance-claim' });
    assert.equal(issued.data.status, 'success');
    assert.equal((await db.query("SELECT id FROM identity_verification_tokens WHERE claim_request_id='governance-claim' AND status='active'"))[0].length, 1);
    assert.equal((await call('claims', { action: 'revoke_codes', claimIds: ['governance-claim', 'governance-other-claim'] })).code, 403);
    assert.equal((await db.query("SELECT id FROM identity_verification_tokens WHERE claim_request_id='governance-claim' AND status='active'"))[0].length, 1);
    assert.equal((await call('claims', { action: 'revoke_codes', claimIds: ['governance-claim'] })).data.status, 'success');
    assert.equal((await db.query("SELECT id FROM identity_verification_tokens WHERE claim_request_id='governance-claim' AND status='active'"))[0].length, 0);
    selectedRole = 'admin';
    const saved = await call('policy', { initialClaimEnabled: false, allowRecoveryCode: true, allowPassphrase: true });
    assert.equal(saved.data.status, 'success');
    assert.equal((await call('policy', { action: 'get' })).data.policy.allow_passphrase, 1);
    assert.equal((await db.query("SELECT allow_passphrase FROM auth_policy WHERE id='default'"))[0][0].allow_passphrase, 1);
    selectedRole = 'user';
    await db.query('UPDATE authorization_rules SET policy_json=? WHERE id=?', [JSON.stringify({ ...policy, capabilities: ['auth.identity.read'] }), 'admin-policy']);
    assert.equal((await call('claims', { action: 'issue_code', claimId: 'governance-claim' })).code, 403);
    assert.equal((await call('policy', { allowPassphrase: false })).code, 403);
    assert.equal((await db.query("SELECT allow_passphrase FROM auth_policy WHERE id='default'"))[0][0].allow_passphrase, 1);
    assert.equal((await call('security/passphrase', { personId: 'admin-target', value: 'test-credential-only' })).code, 403);
    selectedRole = 'admin';
    const target = { personId: 'admin-target' };
    const initial = { ...target, value: 'isolated-passphrase-2048', expectedPassphraseSet: false };
    assert.equal((await call('security', target)).data.passphraseSet, false);
    assert.equal((await call('security/passphrase', { ...initial, expectedPassphraseSet: 'false' })).code, 400);
    assert.equal((await call('security/passphrase', { ...initial, value: 'short' })).data.status, 'passphrase_length_invalid');
    assert.equal((await call('security', target)).data.passphraseSet, false);
    const initialized = await call('security/passphrase', initial);
    assert.equal(initialized.data.status, 'success');
    assert.equal((await call('security', { personId: 'admin-target' })).data.passphraseSet, true);
    const accountId = initialized.data.accountId;
    const unbindBody = { hrId: 'admin-target-hr' };
    async function addBinding(id) {
      await db.query(`INSERT INTO account_wechat_bindings(id,account_id,openid_hash,active_account_id)
        VALUES (?,?,?,?)`, [id, accountId, id, accountId]);
    }
    async function checkUnbind(status, recoveryRequired) {
      const state = async () => (await db.query('SELECT status, recovery_required_at, token_version FROM accounts WHERE id=?', [accountId]))[0][0];
      const before = await state();
      assert.equal(before.status, status);
      const result = await call('unbindHrWechat', unbindBody);
      assert.equal(result.data.status, 'success', JSON.stringify(result));
      assert.equal(result.data.unbound, true);
      assert.equal(result.data.accountStatus, status);
      assert.equal(result.data.recoveryRequired, recoveryRequired);
      assert.deepEqual(await state(), { ...before, token_version: before.token_version + 1 });
      assert.equal((await db.query("SELECT id FROM account_wechat_bindings WHERE account_id=? AND status='active'", [accountId]))[0].length, 0);
      assert.equal((await db.query("SELECT id FROM auth_sessions WHERE account_id=? AND status='active'", [accountId]))[0].length, 0);
      const after = await call('listHrGovernance', { organizationId: 'admin-auth' });
      const row = after.data.rows.find(item => item.personId === target.personId);
      assert.equal(row.auth.status, status);
      assert.equal(row.wxBindStatus, 'unbound');
    }
    assert.equal((await db.query("SELECT id FROM account_recovery_credentials WHERE account_id=? AND method='passphrase' AND status='active'", [accountId]))[0].length, 1);
    assert.equal((await db.query("SELECT id FROM account_wechat_bindings WHERE account_id=? AND status='active'", [accountId]))[0].length, 0);
    const changed = { ...initial, value: 'isolated-new-passphrase-2049' };
    const conflict = await call('security/passphrase', changed);
    assert.equal(conflict.code, 409);
    assert.equal(conflict.data.status, 'passphrase_status_changed');
    const first = await login(initial.value);
    assert.equal(first.status, 'login_success');
    assert.equal(first.bindingOfferCheck, true);
    const { resolveUnifiedSession } = require('../../src/middleware/auth');
    assert.equal((await resolveUnifiedSession(first.token))?.account.personId, target.personId);
    await readOwnSecurity(first.token);
    assert.equal((await call('security/passphrase', { ...changed, expectedPassphraseSet: true })).data.status, 'success');
    assert.equal((await login(initial.value)).status, 'login_failed');
    assert.equal((await login(changed.value)).status, 'login_success');
    await readOwnSecurity(first.token);
    selectedRole = 'user';
    const resetOnly = { ...policy, capabilities: ['auth.accounts.resetPassphrase'],
      scopes: [{ kind: 'people', ids: [target.personId] }] };
    const setPolicy = rule => db.query('UPDATE authorization_rules SET policy_json=? WHERE id=?', [JSON.stringify(rule), 'admin-policy']);
    await setPolicy(resetOnly);
    const directory = await call('listHrGovernance', { organizationId: 'admin-auth' });
    assert.equal(directory.code, 200, JSON.stringify(directory));
    assert.deepEqual(directory.data.rows.map(row => row.personId), [target.personId]);
    const operations = directory.data.rows[0].accountOperations;
    assert.equal(Object.hasOwn(directory.data.rows[0], 'wxBindStatus'), false);
    assert.equal(directory.data.rows[0].canGlobalAccountManage, false);
    assert.equal(directory.data.capabilities.canGlobalAccountManage, false);
    assert.deepEqual(Object.keys(operations).filter(key => operations[key]), ['resetPassphrase']);
    const security = await call('security', target);
    assert.equal(security.code, 200, JSON.stringify(security));
    assert.deepEqual(security.data, { status: 'success', accountExists: true, canGlobalManage: false,
      accountOperations: operations, passphraseSet: true });
    const reset = { ...initial, expectedPassphraseSet: true };
    assert.equal((await call('security/passphrase/revoke', target)).code, 403);
    assert.equal((await call('accounts', { action: 'freeze', ...target })).code, 403);
    assert.equal((await call('security', { ...target, organizationId: 'other' })).code, 403);
    assert.equal((await call('security/passphrase', { ...reset, organizationId: 'other' })).code, 403);
    assert.equal((await call('security/passphrase', reset)).data.status, 'success');
    assert.equal((await call('security', target)).data.passphraseSet, true);
    assert.equal((await login(changed.value)).status, 'login_failed');
    assert.equal((await login(reset.value)).status, 'login_success');
    await setPolicy({ ...resetOnly, scopes: [{ kind: 'records', ids: [accountId] }] });
    assert.equal((await call('security', target)).data.accountOperations.resetPassphrase, true);
    assert.equal((await call('security/passphrase', { ...changed, expectedPassphraseSet: true })).data.status, 'success');
    assert.equal((await login(changed.value)).status, 'login_success');
    await setPolicy({ ...resetOnly, scopes: [{ kind: 'organization' }] });
    assert.equal((await call('security/passphrase', { ...reset, personId: 'admin-actor' })).code, 403);
    await setPolicy({ ...resetOnly, scopes: [{ kind: 'people', ids: ['admin-actor'] }] });
    assert.equal((await call('security', target)).code, 403);
    assert.equal((await call('security/passphrase', reset)).code, 403);
    await setPolicy({ ...resetOnly, capabilities: ['auth.accounts.read'] });
    assert.equal((await call('security', target)).data.accountOperations.resetPassphrase, false);
    assert.equal((await call('security/passphrase', reset)).code, 403);
    assert.equal((await login(changed.value)).status, 'login_success');
    await db.query('UPDATE authorization_rules SET policy_json=? WHERE id=?', [JSON.stringify({ ...policy,
      capabilities: ['auth.accounts.read', 'auth.accounts.update', 'auth.recovery.update', 'auth.identity.read', 'auth.identity.verify'],
      scopes: [{ kind: 'organization' }] }), 'admin-policy']);
    // 组织内账号治理通过普通岗位上的正式权限执行，仍限制当前组织。
    const denyReset = { ...resetOnly, id: 'deny-account-reset', effect: 'deny' };
    await db.query('INSERT INTO authorization_rules(id,org_id,name,policy_json) VALUES (?,?,?,?)',
      [denyReset.id, policy.organizationId, '禁止指定成员重置', JSON.stringify(denyReset)]);
    assert.equal((await call('security', target)).data.accountOperations.resetPassphrase, false);
    assert.equal((await call('security/passphrase', reset)).code, 403);
    await db.query('DELETE FROM authorization_rules WHERE id=? AND org_id=?', [denyReset.id, policy.organizationId]);
    await addBinding('governance-verified-binding');
    assert.equal((await call('unbindHrWechat', { hrId: 'governance-other-hr', organizationId: 'other' })).code, 403);
    await checkUnbind('verified', false);
    assert.equal((await login(changed.value)).status, 'login_success');
    await addBinding('governance-frozen-binding');
    assert.equal((await call('accounts', { action: 'freeze', personId: 'admin-target' })).data.status, 'success');
    assert.equal((await db.query('SELECT status FROM accounts WHERE id=?', [accountId]))[0][0].status, 'frozen');
    await checkUnbind('frozen', false);
    assert.equal((await call('accounts', { action: 'unfreeze', personId: 'admin-target' })).data.status, 'success');
    assert.equal((await call('security/passphrase/revoke', { personId: 'admin-target' })).data.status, 'success');
    assert.equal((await call('security', { personId: 'admin-target' })).data.passphraseSet, false);
    assert.equal((await call('security/passphrase', { ...changed, expectedPassphraseSet: true })).code, 409);
    assert.equal((await login(changed.value)).status, 'login_failed');
    // 已发布客户端仍然能在清除后重新设置并登录。
    assert.equal((await call('security/passphrase', { ...target, value: initial.value })).data.status, 'success');
    assert.equal((await call('security', target)).data.passphraseSet, true);
    assert.equal((await login(initial.value)).status, 'login_success');
    assert.equal((await call('security/passphrase/revoke', target)).data.status, 'success');
    assert.equal((await call('claims', { action: 'list', organizationId: 'other' })).code, 403);
    assert.equal((await call('claims', { action: 'issue_code', claimId: 'governance-other-claim' })).code, 403);
    // 旧账号需要恢复时，冻结期间解除微信绑定也必须保留恢复时间。
    await db.query("UPDATE accounts SET status='recovery_required', recovery_required_at=NOW() WHERE id=?", [accountId]);
    await addBinding('governance-recovery-binding');
    assert.equal((await call('accounts', { action: 'freeze', ...target })).data.status, 'success');
    const unbindOnly = { ...resetOnly, capabilities: ['auth.accounts.unbindWechat'] };
    await setPolicy(unbindOnly);
    const checkBindingView = async expected => {
      const list = await call('listHrGovernance', { organizationId: 'admin-auth' });
      assert.equal(list.code, 200);
      assert.deepEqual(list.data.rows.map(item => item.personId), [target.personId]);
      const member = list.data.rows[0];
      assert.equal(member.wxBindStatus, expected);
      assert.deepEqual(member.auth, { status: 'frozen' });
      assert.deepEqual(Object.keys(member.accountOperations).filter(key => member.accountOperations[key]), ['unbindWechat']);
      assert.equal(member.canGlobalAccountManage, false);
      assert.equal(Object.hasOwn(member, 'studentId'), false);
    };
    await checkBindingView('bound');
    assert.equal((await call('security', target)).code, 403);
    assert.equal((await call('unbindHrWechat', { hrId: 'governance-actor-hr' })).code, 403);
    assert.equal((await call('unbindHrWechat', { ...unbindBody, organizationId: 'other' })).code, 403);
    await setPolicy({ ...unbindOnly, scopes: [{ kind: 'records', ids: ['admin-account'] }] });
    assert.equal((await call('unbindHrWechat', unbindBody)).code, 403);
    await setPolicy(unbindOnly);
    await checkBindingView('bound');
    assert.equal((await call('accounts', { action: 'unfreeze', ...target })).code, 403);
    await checkUnbind('frozen', true);
    await checkBindingView('unbound');
    assert.equal((await call('security', target)).code, 403);
    const freezeOnly = { ...resetOnly, capabilities: ['auth.accounts.freeze'] };
    await setPolicy(freezeOnly);
    assert.equal((await call('accounts', { action: 'list' })).code, 403);
    assert.equal((await call('recoveries', { action: 'list' })).code, 403);
    assert.equal((await call('accounts', { action: 'unfreeze', ...target, organizationId: 'other' })).code, 403);
    assert.equal((await call('unbindHrWechat', unbindBody)).code, 403);
    const restored = await call('accounts', { action: 'unfreeze', ...target });
    assert.equal(restored.data.status, 'success', JSON.stringify(restored));
    assert.equal(restored.data.accountStatus, 'recovery_required');
    await setPolicy({ ...freezeOnly, scopes: [{ kind: 'records', ids: ['admin-account'] }] });
    assert.equal((await call('accounts', { action: 'freeze', ...target })).code, 403);
    await setPolicy({ ...freezeOnly, scopes: [{ kind: 'records', ids: [accountId] }] });
    assert.equal((await call('accounts', { action: 'freeze', ...target })).data.accountStatus, 'frozen');
    assert.equal((await call('accounts', { action: 'unfreeze', ...target })).data.accountStatus, 'recovery_required');
    await setPolicy({ ...resetOnly, capabilities: ['auth.accounts.read', 'auth.accounts.unbindWechat'] });
    await addBinding('governance-recovery-unfrozen-binding');
    await checkUnbind('recovery_required', true);

    const identity = require('../../src/core/models/unifiedIdentity');
    const bootstrap = await identity.createBootstrapSession('isolated-governance-recovery');
    const recovery = await identity.startRecovery(bootstrap.id,
      { studentId: 'ADMIN-B', name: '新增管理身份', organizationId: 'admin-auth' });
    const approve = { action: 'approve', recoveryRequestId: recovery.recoveryRequestId };
    const issue = { action: 'issue_codes', accountIds: [accountId], organizationId: 'admin-auth' };
    const revoke = { ...issue, action: 'revoke_codes' };
    const recoveryStatus = async () => (await db.query('SELECT status FROM account_recovery_requests WHERE id=?',
      [recovery.recoveryRequestId]))[0][0].status;
    const activeCodes = async () => (await db.query("SELECT id FROM account_recovery_credentials WHERE account_id=? AND method='recovery_code' AND status='active'", [accountId]))[0].length;
    const legacyWrite = { ...resetOnly, capabilities: ['auth.accounts.update'] };
    const restricted = ['auth.accounts.freeze', 'auth.accounts.manageRecoveryCode', 'auth.accounts.approveRecovery'];
    const otherScope = { ...policy, id: 'governance-other-scope', capabilities: restricted,
      scopes: [{ kind: 'records', ids: ['admin-account'] }] };
    const assertNoImplicitAccess = async () => {
      assert.equal((await call('accounts', { action: 'freeze', ...target })).code, 403);
      for (const body of [issue, revoke, approve]) assert.equal((await call('recoveries', body)).code, 403);
      assert.equal(await recoveryStatus(), 'pending');
      assert.equal(await activeCodes(), 0);
    };
    await setPolicy(legacyWrite);
    await assertNoImplicitAccess();
    await db.query('INSERT INTO authorization_rules(id,org_id,name,policy_json) VALUES (?,?,?,?)',
      [otherScope.id, policy.organizationId, '另一账号单独授权', JSON.stringify(otherScope)]);
    await assertNoImplicitAccess();
    await setPolicy({ ...policy, capabilities: ['auth.accounts.update', 'auth.recovery.update'] });
    const explicitDeny = { ...otherScope, effect: 'deny', scopes: resetOnly.scopes };
    await db.query('UPDATE authorization_rules SET policy_json=? WHERE id=?', [JSON.stringify(explicitDeny), otherScope.id]);
    await assertNoImplicitAccess();
    await db.query('DELETE FROM authorization_rules WHERE id=?', [otherScope.id]);

    const codeOnly = { ...resetOnly, capabilities: ['auth.accounts.manageRecoveryCode'] };
    await setPolicy(codeOnly);
    assert.equal((await call('recoveries', approve)).code, 403);
    assert.equal((await call('recoveries', { ...issue, organizationId: 'other' })).code, 403);
    assert.equal((await call('recoveries', { ...issue, accountIds: [accountId, 'admin-account'] })).code, 403);
    assert.equal(await activeCodes(), 0);
    const issuedRecovery = await call('recoveries', issue);
    assert.equal(issuedRecovery.data.status, 'success');
    assert.equal(issuedRecovery.data.issued.length, 1);
    assert.equal(Object.hasOwn(issuedRecovery.data.issued[0], 'studentId'), false);
    assert.equal(await activeCodes(), 1);
    assert.equal((await call('recoveries', { ...revoke, accountIds: [accountId, 'admin-account'] })).code, 403);
    assert.equal(await activeCodes(), 1);
    assert.equal((await call('recoveries', revoke)).data.revoked, 1);
    assert.equal(await activeCodes(), 0);

    await setPolicy({ ...resetOnly, capabilities: ['auth.accounts.approveRecovery'] });
    assert.equal((await call('recoveries', issue)).code, 403);
    assert.equal((await call('recoveries', revoke)).code, 403);
    assert.equal((await call('recoveries', { ...approve, organizationId: 'other' })).code, 403);
    assert.equal(await recoveryStatus(), 'pending');
    assert.equal((await call('recoveries', approve)).data.status, 'success');
    assert.equal(await recoveryStatus(), 'completed');
    assert.equal((await db.query('SELECT status FROM accounts WHERE id=?', [accountId]))[0][0].status, 'verified');
    assert.equal((await db.query("SELECT id FROM account_wechat_bindings WHERE account_id=? AND status='active'", [accountId]))[0].length, 1);

    // 同一成员两组织中有同设备登录。按实际前端请求分别验证清除口令、退出单次登录和组合授权。
    const revokeOnly = { ...resetOnly, capabilities: ['auth.accounts.revokePassphrase'] };
    const sessionOnly = { ...resetOnly, capabilities: ['auth.accounts.revokeSession'] };
    const directoryAuth = async () => {
      const list = await call('listHrGovernance', { organizationId: 'admin-auth' });
      assert.deepEqual(list.data.rows.map(row => row.personId), [target.personId]);
      return list.data.rows[0].auth;
    };
    await setPolicy(resetOnly);
    assert.equal((await call('security/passphrase', initial)).data.status, 'success');
    const device = 'a'.repeat(64);
    for (const [id, org] of [['first', 'admin-auth'], ['second', 'admin-auth'], ['outside', 'other']]) {
      await db.query(`INSERT INTO auth_sessions(id,account_id,openid_hash,organization_id,device_model,device_key_hash,token_version,expires_at)
        SELECT ?,id,'',?,'Model',?,token_version,UTC_TIMESTAMP()+INTERVAL 1 DAY FROM accounts WHERE id=?`,
      ['governance-' + id, org, device, accountId]);
    }
    const sessionBody = { ...target, sessionId: 'governance-first' };
    const deviceBody = { ...target, deviceKey: device };
    const endLogin = body => call('security/sessions/revoke', body);
    await setPolicy(revokeOnly);
    assert.deepEqual(await directoryAuth(), { status: 'verified', hasPassphrase: true });
    assert.equal((await call('security', target)).code, 403);
    assert.equal((await endLogin(sessionBody)).code, 403);
    assert.equal((await call('security/passphrase/revoke', { ...target, organizationId: 'other' })).code, 403);
    assert.equal((await call('security/passphrase', reset)).code, 403);
    assert.equal((await call('security/passphrase/revoke', target)).data.status, 'success');
    assert.deepEqual(await directoryAuth(), { status: 'verified', hasPassphrase: false });
    await setPolicy(sessionOnly);
    assert.deepEqual(await directoryAuth(), { status: 'verified' });
    const loginDetail = (await call('security', target)).data;
    assert.equal(loginDetail.status, 'success');
    assert.deepEqual(loginDetail.sessions.map(s => s.id).sort(), ['governance-first', 'governance-second']);
    for (const row of loginDetail.sessions) assert.deepEqual(Object.keys(row).sort(), ['deviceLabel', 'id', 'lastSeenAt']);
    for (const key of ['account','passphraseSet','devices','bindingStatus']) assert.equal(Object.hasOwn(loginDetail, key), false);
    assert.equal((await call('security/passphrase/revoke', target)).code, 403);
    assert.equal((await endLogin(deviceBody)).code, 403);
    assert.equal((await endLogin({ ...sessionBody, sessionId: 'governance-outside' })).data.status, 'not_found');
    await setPolicy({ ...sessionOnly, scopes: [{ kind: 'records', ids: ['admin-account'] }] });
    assert.equal((await endLogin(sessionBody)).code, 403);
    assert.equal((await call('security', target)).code, 403);
    await setPolicy(sessionOnly);
    assert.equal((await endLogin(sessionBody)).data.status, 'success');
    assert.deepEqual((await call('security', target)).data.sessions.map(s => s.id), ['governance-second']);
    await setPolicy({ ...sessionOnly, capabilities: ['auth.accounts.revokePassphrase','auth.accounts.revokeSession'] });
    assert.deepEqual(await directoryAuth(), { status: 'verified', hasPassphrase: false });
    assert.equal(Object.hasOwn((await call('security', target)).data, 'passphraseSet'), false);
    await setPolicy({ ...sessionOnly, capabilities: ['auth.accounts.resetPassphrase','auth.accounts.revokeSession'] });
    const combined = (await call('security', target)).data;
    assert.equal(combined.passphraseSet, false);
    assert.deepEqual(combined.sessions.map(s => s.id), ['governance-second']);
    await setPolicy({ ...sessionOnly, capabilities: ['auth.accounts.read','auth.accounts.revokeSession'] });
    assert.equal((await endLogin(deviceBody)).data.revokedCount, 1);
    assert.deepEqual((await call('security', target)).data.sessions, []);
    assert.equal((await db.query("SELECT status FROM auth_sessions WHERE id='governance-outside'"))[0][0].status, 'active');
  } finally {
    await new Promise(resolve => listener.close(resolve));
  }
};
