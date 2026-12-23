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
    const path = name === 'listHrGovernance' ? name : 'admin/auth/' + name;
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
    assert.equal((await call('accounts', { action: 'freeze', personId: 'admin-target' })).data.status, 'success');
    assert.equal((await db.query('SELECT status FROM accounts WHERE id=?', [accountId]))[0][0].status, 'frozen');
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
  } finally {
    await new Promise(resolve => listener.close(resolve));
  }
};
