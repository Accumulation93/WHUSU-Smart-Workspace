'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const mysql = require('mysql2/promise');

async function checkDictionaryPages(connection, support) {
  const ids = Array.from({ length: 30 }, (_, i) => 'page-' + i).reverse();
  await connection.beginTransaction();
  try {
    const rows = ids.map(id => [id, 'a', id, id + '说明']);
    for (const table of ['departments', 'assignment_natures', 'identities']) {
      await connection.query('INSERT INTO ?? (id,org_id,name,description) VALUES ?', [table, rows]);
    }
    await connection.query('INSERT INTO work_groups(id,org_id,name,description,department_id) VALUES ?',
      [rows.map(row => [...row, row[0]])]);
    await connection.query('INSERT INTO identity_nature_links(org_id,identity_id,nature_id) VALUES ?',
      [ids.slice(1).flatMap(id => [['a', id, id], ['a', id, 'new-nature']])]);
    for (const kind of ['hr.departments', 'hr.assignmentNatures', 'hr.identities', 'hr.workGroups']) {
      const adapter = support.adapter(kind);
      let calls = 0;
      const counted = { query(...args) { calls++; return connection.query(...args); } };
      const page = await adapter.sourcePage(counted, 'a', ids);
      assert.equal(calls, kind === 'hr.identities' ? 2 : 1);
      assert.equal(page.size, ids.length);
      for (const id of ids) {
        const single = await adapter.source(connection, 'a', id);
        assert.deepEqual(page.get(id), single);
        assert.equal(support.digest(page.get(id)), support.digest(single));
      }
      await assert.rejects(adapter.sourcePage(connection, 'b', ids), { code: 'config_copy_missing' });
    }
  } finally {
    await connection.rollback();
  }
}

async function run() {
  const host = process.env.DEPLOY_TEST_DB_HOST || '127.0.0.1';
  const port = Number(process.env.DEPLOY_TEST_DB_PORT || 3362);
  const database = 'config_batch_test_' + process.pid + '_' + Date.now();
  const username = 'copy_batch_' + process.pid;
  const password = crypto.randomBytes(24).toString('hex');
  const admin = await mysql.createConnection({ host, port, user: process.env.TEST_DB_ADMIN_USER || 'root',
    password: process.env.TEST_DB_ADMIN_PASSWORD || '', multipleStatements: true, timezone: 'Z' });
  let pool, httpServer;
  let checks = 0;
  const checked = message => { checks++; process.stdout.write('PASS ' + message + '\n'); };
  try {
    await admin.query('CREATE DATABASE ?? CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci', [database]);
    await admin.query("CREATE USER ?@'%' IDENTIFIED BY ?", [username, password]);
    await admin.query("GRANT ALL PRIVILEGES ON ??.* TO ?@'%'", [database, username]);
    await admin.query('USE ??', [database]);
    await admin.query(fs.readFileSync(path.join(__dirname, '../db/init.sql'), 'utf8'));
    await admin.query(`CREATE TABLE cache_domain_versions(org_id VARCHAR(64),domain VARCHAR(32),version BIGINT UNSIGNED NOT NULL,PRIMARY KEY(org_id,domain));
      INSERT INTO organizations(id,name) VALUES ('a','来源组织'),('b','接收组织乙'),('c','接收组织丙'),('outside','其他组织');`);
    for (const file of ['20261031160000_unified_authorization.sql', '20261101023000_organization_config_copy.sql',
      '20261110190000_assignment_nature_description.sql', '20261111010000_assignment_nature_initialization.sql',
      '20261111100000_identity_nature_links.sql', '20261111104000_identity_name_exact_key.sql',
      '20261111101000_business_rule_natures.sql',
      '20261018230000_hr_contact_directory.sql', '20261019210000_unified_calendar.sql',
      '20261101013000_organization_venue_purposes.sql', '20261101100000_venue_purpose_storage_transition.sql',
      '20261124130000_merge_duplicate_authorization_roles.sql',
      '20261129160000_organization_config_batches.sql']) {
      const migration = fs.readFileSync(path.join(__dirname, '../db/deploy', file), 'utf8');
      await admin.query(migration);
      await admin.query(migration);
    }
    checked('全部测试迁移连续执行两次');
    await admin.query(`UPDATE authorization_organizations SET mode='enforced';
      UPDATE identity_nature_rollouts SET enabled=1;
      UPDATE venue_purpose_storage_transition SET phase='organization';
      INSERT INTO persons(id,name,student_id,normalized_student_id) VALUES ('actor','复制操作人','test-actor','test-actor');
      INSERT INTO accounts(id,person_id) VALUES ('account','actor');
      INSERT INTO admin_grants(id,person_id,org_id,admin_level) VALUES ('super','actor','','super_admin');
      INSERT INTO departments(id,org_id,name,description) VALUES ('dep','a','事务部门','部门说明'),('dep-2','a','第二部门','');
      INSERT INTO work_groups(id,org_id,name,description,department_id) VALUES ('group','a','事务职能组','职能组说明','dep');
      INSERT INTO assignment_natures(id,org_id,name,description) VALUES ('new-nature','a','批内岗位性质','性质说明');
      INSERT INTO identities(id,org_id,name,description) VALUES ('identity','a','批内身份','身份说明');
      INSERT INTO identity_nature_links(org_id,identity_id,nature_id) VALUES ('a','identity','new-nature');`);
    for (const org of ['a','b','c','outside']) await admin.query(`INSERT INTO auth_sessions(id,account_id,openid_hash,context_id,context_type,
      context_subject_id,organization_id,role,token_version,expires_at) VALUES (?, 'account','',?,'admin','super',?,'admin',1,UTC_TIMESTAMP()+INTERVAL 1 DAY)`, ['session-' + org, 'context-' + org, org]);
    Object.assign(process.env, { DB_HOST: host, DB_PORT: String(port), DB_NAME: database, DB_USER: username, DB_PASSWORD: password,
      AUTH_IDENTITY_SECRET: crypto.randomBytes(48).toString('hex') });
    pool = require('../src/config/db');
    const copy = require('../src/core/services/organizationConfigCopy');
    const legacyModel = require('../src/core/models/organizationConfigCopy');
    const ref = org => ({ accountId: 'account', personId: 'actor', sessionId: 'session-' + org, contextId: 'context-' + org, organizationId: org });
    const express = require('express');
    const app = express(); app.use(express.json());
    // 注入已认证会话边界；权限服务仍从隔离数据库重新读取账号、会话和超级管理员资格。
    app.use((req, _res, next) => {
      const org = req.get('x-test-org') || 'a';
      req.authAccount = { id: 'account', personId: 'actor' };
      req.authSession = { id: 'session-' + org };
      req.authContext = { contextId: 'context-' + org, organizationId: org, personId: 'actor', role: 'admin', adminGrantId: 'super' };
      next();
    });
    app.use(require('../src/core/routes/authorization'));
    httpServer = await new Promise(resolve => { const server = app.listen(0, '127.0.0.1', () => resolve(server)); });
    async function post(route, body, org = 'a') {
      const response = await fetch('http://127.0.0.1:' + httpServer.address().port + '/' + route, { method: 'POST',
        headers: { 'content-type': 'application/json', 'x-test-org': org }, body: JSON.stringify(body) });
      const result = await response.json();
      assert.equal(response.status, 200, JSON.stringify(result));
      assert.equal(result.status, 'success', JSON.stringify(result));
      return result;
    }
    async function source(kind, sourceRecordId, organizationId = 'a') {
      const selected = legacyModel.batchSupport.adapter(kind);
      const payload = selected.normalize(await selected.source(admin, organizationId, sourceRecordId));
      return { kind, sourceRecordId, sourceRevision: legacyModel.batchSupport.digest(payload) };
    }
    const directory = await post('getOrganizationConfigurationBatchWorkspace', { tab:'source' });
    assert(directory.items.some(item => item.kind==='hr.departments' && item.id==='dep' && item.sourceRevision));
    assert(directory.items.some(item => item.kind==='hr.workGroups' && item.id==='group'));
    assert.equal(directory.next,''); assert.equal(directory.organizations.length,3);
    checked('来源目录一次返回跨类型完整配置及内容版本');
    await checkDictionaryPages(admin, legacyModel.batchSupport);
    checked('四类字典每页30项只需1至2次读取，逐项内容和版本完全一致，错组织拒绝');
    const initial = { requestId: 'share-initial', items: [await source('hr.workGroups', 'group'), await source('hr.departments', 'dep')], targetOrganizationIds: ['b','c'] };
    const shared = await post('shareOrganizationConfigurationBatch', initial);
    const retry = await post('shareOrganizationConfigurationBatch', initial);
    assert.equal(retry.id, shared.id);
    assert.equal((await admin.query('SELECT COUNT(*) n FROM organization_config_batches'))[0][0].n, 1);
    assert.equal((await admin.query('SELECT COUNT(*) n FROM organization_config_batch_recipients'))[0][0].n, 2);
    assert.equal((await admin.query('SELECT COUNT(*) n FROM organization_config_shares'))[0][0].n, 0);
    await assert.rejects(copy.shareBatch({ ...initial, targetOrganizationIds: ['b'] }, ref('a')), { code: 'config_copy_conflict' });
    checked('真实HTTP一次分享两类配置给两个组织，同请求重复分享不新增');
    const incoming = await post('getOrganizationConfigurationBatchWorkspace', { tab: 'incoming' }, 'b');
    assert.equal(incoming.items.length, 1); assert.equal(incoming.items[0].items.length, 2);
    const detail = await post('getOrganizationConfigurationBatch', { id: shared.id, tab: 'incoming' }, 'b');
    const group = detail.items.find(item => item.kind === 'hr.workGroups');
    const department = detail.items.find(item => item.kind === 'hr.departments');
    await assert.rejects(copy.batchDetail({ id: shared.id, tab: 'incoming' }, ref('outside')), { code: 'config_copy_missing' });
    await assert.rejects(copy.receive({ shareId: shared.id, shareVersion: 1, requestId: 'split' }, ref('b')), { code: 'config_copy_unavailable' });
    await assert.rejects(copy.apply({ id: group.id, version: 1 }, ref('b')), { code: 'config_copy_missing' });
    await assert.rejects(copy.revoke({ id: group.id, version: 1 }, ref('a')), { code: 'config_copy_missing' });
    checked('接收按批次展示；越组织和旧单项接口均不能拆批');
    await post('receiveOrganizationConfigurationBatch', { id: shared.id, version: 1, requestId: 'receive-b' }, 'b');
    await post('receiveOrganizationConfigurationBatch', { id: shared.id, version: 1, requestId: 'receive-b-again' }, 'b');
    assert.equal((await admin.query("SELECT state FROM organization_config_batch_recipients WHERE batch_id=? AND org_id='c'", [shared.id]))[0][0].state, 'available');
    const choices = await post('getOrganizationConfigurationBatchCandidates', { id: shared.id, itemId: group.id }, 'b');
    assert(choices.choices.department.some(row => row.id === 'batch:' + department.id));
    const applyInput = { id: shared.id, version: 1, items: [
      { itemId: group.id, references: { departmentId: 'batch:' + department.id } }, { itemId: department.id, references: {} }
    ] };
    const preview = await post('previewOrganizationConfigurationBatch', applyInput, 'b');
    assert.equal(preview.canApply, true);
    assert.equal((await admin.query("SELECT COUNT(*) n FROM departments WHERE org_id='b' AND name='事务部门'"))[0][0].n, 0);
    assert.equal((await admin.query("SELECT state FROM organization_config_batch_recipients WHERE batch_id=? AND org_id='b'", [shared.id]))[0][0].state, 'draft');
    checked('显式批内引用可选择，完整预览强制回滚且另一接收组织不变');
    await assert.rejects(copy.applyBatch({ ...applyInput, items: applyInput.items.slice(0,1), previewToken: preview.previewToken }, ref('b')), { code: 'config_copy_reference' });
    await assert.rejects(copy.applyBatch({ ...applyInput, previewToken: 'a'.repeat(64) }, ref('b')), { code: 'config_copy_conflict' });
    assert.equal((await admin.query("SELECT COUNT(*) n FROM departments WHERE org_id='b' AND name='事务部门'"))[0][0].n, 0);
    const applied = await post('applyOrganizationConfigurationBatch', { ...applyInput, previewToken: preview.previewToken }, 'b');
    assert.equal(applied.state, 'applied');
    const reread = await post('getOrganizationConfigurationBatch', { id: shared.id, tab: 'drafts' }, 'b');
    assert.equal(reread.state, 'applied'); assert.equal(reread.draftVersion, 2);
    const copiedDepartment = reread.items.find(item => item.id === department.id).resultId;
    const copiedGroup = reread.items.find(item => item.id === group.id).resultId;
    assert.equal((await admin.query('SELECT department_id FROM work_groups WHERE org_id=? AND id=?', ['b', copiedGroup]))[0][0].department_id, copiedDepartment);
    const repeated = await post('applyOrganizationConfigurationBatch', { ...applyInput, previewToken: preview.previewToken }, 'b');
    assert.equal(repeated.resultIds[group.id], copiedGroup);
    checked('整批HTTP提交成功并回读关联；缺项和伪造预览均整单不写；重复提交不新增');
    const bCount = (await admin.query("SELECT COUNT(*) n FROM departments WHERE org_id='b'"))[0][0].n;
    const rollbackShare = await copy.shareBatch({ requestId: 'share-rollback', items: [await source('hr.departments','dep-2'), await source('hr.departments','dep')], targetOrganizationIds: ['b'] }, ref('a'));
    await copy.receiveBatch({ id: rollbackShare.id, version: 1, requestId: 'receive-rollback' }, ref('b'));
    const rollbackDetail = await copy.batchDetail({ id: rollbackShare.id, tab: 'drafts' }, ref('b'));
    await assert.rejects(copy.previewBatch({ id: rollbackShare.id, version: 1, items: rollbackDetail.items.map(item => ({ itemId: item.id, references: {} })) }, ref('b')), { code: 'config_copy_duplicate' });
    assert.equal((await admin.query("SELECT COUNT(*) n FROM departments WHERE org_id='b'"))[0][0].n, bCount);
    checked('后续配置重名失败时先创建的部门也完全回滚');
    await admin.query("UPDATE departments SET description='来源刚刚变化' WHERE id='dep-2' AND org_id='a'");
    await assert.rejects(copy.shareBatch({ requestId: 'stale-source', items: [initial.items[1], { ...await source('hr.departments','dep-2'), sourceRevision: '0'.repeat(64) }], targetOrganizationIds: ['c'] }, ref('a')), { code: 'config_copy_conflict' });
    assert.equal((await admin.query("SELECT COUNT(*) n FROM organization_config_batches WHERE request_id='stale-source'"))[0][0].n, 0);
    await copy.receiveBatch({ id: shared.id, version: 1, requestId: 'receive-c' }, ref('c'));
    await copy.revokeBatch({ id: shared.id, version: 1 }, ref('a'));
    await copy.revokeBatch({ id: shared.id, version: 1 }, ref('a'));
    await assert.rejects(copy.previewBatch(applyInput, ref('c')), { code: 'config_copy_unavailable' });
    assert.equal((await copy.batchDetail({ id: shared.id, tab: 'drafts' }, ref('b'))).state, 'applied');
    checked('来源版本变化拒绝分享；撤销整批阻止其他组织未应用草稿且保留既有结果');
    const identityShare = await copy.shareBatch({ requestId: 'identity-batch', items: [await source('hr.identities','identity'), await source('hr.assignmentNatures','new-nature')], targetOrganizationIds: ['c'] }, ref('a'));
    await copy.receiveBatch({ id: identityShare.id, version: 1, requestId: 'identity-receive' }, ref('c'));
    const identityDetail = await copy.batchDetail({ id: identityShare.id, tab: 'drafts' }, ref('c'));
    const identityItem = identityDetail.items.find(item => item.kind === 'hr.identities');
    const natureItem = identityDetail.items.find(item => item.kind === 'hr.assignmentNatures');
    const identityInput = { id: identityShare.id, version: 1, items: [
      { itemId: identityItem.id, references: { natureIds: ['batch:' + natureItem.id], natureMapping: { 'new-nature': 'batch:' + natureItem.id }, descriptionChoice: '' } },
      { itemId: natureItem.id, references: {} }
    ] };
    const identityPreview = await post('previewOrganizationConfigurationBatch', identityInput, 'c');
    assert.equal(identityPreview.identityPreviews[0].mode, 'create');
    assert.deepEqual(identityPreview.identityPreviews[0].natureNames, ['批内岗位性质']);
    assert.equal((await admin.query("SELECT COUNT(*) n FROM assignment_natures WHERE org_id='c' AND name='批内岗位性质'"))[0][0].n, 0);
    const identityResult = await post('applyOrganizationConfigurationBatch', { ...identityInput, previewToken: identityPreview.previewToken }, 'c');
    const [links] = await admin.query('SELECT nature_id FROM identity_nature_links WHERE org_id=? AND identity_id=?', ['c',identityResult.resultIds[identityItem.id]]);
    assert.equal(links[0].nature_id, identityResult.resultIds[natureItem.id]);
    checked('身份与岗位性质同批复制，真实权限服务预览/保存及关联回读通过');
    const legacyShare = await copy.share({ kind:'hr.departments', sourceRecordId:'dep-2', targetOrganizationId:'c' }, ref('a'));
    const oldList = await copy.batchWorkspace({ tab:'incoming' }, ref('c'));
    assert(oldList.items.some(item => item.id === legacyShare.id && item.legacy && item.items.length === 1));
    const oldDraft = await copy.receiveBatch({ id:legacyShare.id, version:1, requestId:'legacy-receive', legacy:true }, ref('c'));
    const oldDetail = await copy.batchDetail({ id:oldDraft.id, tab:'drafts', legacy:true }, ref('c'));
    assert.equal(oldDetail.items.length,1);
    assert(oldDetail.createdAt);
    assert.equal((await copy.receiveBatch({ id:legacyShare.id, version:1, requestId:'legacy-repeat', legacy:true }, ref('c'))).id,oldDraft.id);
    const oldInput = { id:oldDraft.id, version:1, legacy:true, items:[{ itemId:oldDraft.id, references:{} }] };
    const oldPreview = await copy.previewBatch(oldInput,ref('c'));
    assert.equal((await admin.query("SELECT COUNT(*) n FROM departments WHERE org_id='c' AND name='第二部门'"))[0][0].n,0);
    await copy.applyBatch({ ...oldInput,previewToken:oldPreview.previewToken },ref('c'));
    assert.equal((await admin.query("SELECT COUNT(*) n FROM departments WHERE org_id='c' AND name='第二部门'"))[0][0].n,1);
    checked('旧客户端单项分享无迁移改写，并在新页按独立历史批次展示');
    await admin.query("INSERT INTO identities(id,org_id,name,description) VALUES ('existing-id','b','批内身份','接收组织原说明')");
    await admin.query("INSERT INTO identity_nature_links(org_id,identity_id,nature_id) VALUES ('b','existing-id','staff')");
    const mergeShare = await copy.shareBatch({ requestId:'identity-merge', items:[await source('hr.identities','identity')], targetOrganizationIds:['b'] },ref('a'));
    await copy.receiveBatch({ id:mergeShare.id,version:1,requestId:'merge-receive' },ref('b'));
    const mergeDetail = await copy.batchDetail({ id:mergeShare.id,tab:'drafts' },ref('b'));
    const mergeInput = { id:mergeShare.id,version:1,items:[{ itemId:mergeDetail.items[0].id,
      references:{ natureIds:['staff'],natureMapping:{'new-nature':'staff'},descriptionChoice:'' } }] };
    const unresolved = await copy.previewBatch(mergeInput,ref('b'));
    assert.equal(unresolved.canApply,false); assert.equal(unresolved.previewToken,'');
    assert.equal(unresolved.identityPreviews[0].descriptionConflict,true);
    mergeInput.items[0].references.descriptionChoice='incoming';
    const resolved = await copy.previewBatch(mergeInput,ref('b'));
    await admin.query("UPDATE identities SET description='并发变更说明' WHERE org_id='b' AND id='existing-id'");
    await assert.rejects(copy.applyBatch({ ...mergeInput,previewToken:resolved.previewToken },ref('b')),{code:'config_copy_conflict'});
    assert.equal((await admin.query("SELECT description FROM identities WHERE org_id='b' AND id='existing-id'"))[0][0].description,'并发变更说明');
    const freshMerge = await copy.previewBatch(mergeInput,ref('b'));
    await admin.query("DELETE FROM identity_nature_links WHERE org_id='b' AND identity_id='existing-id'; DELETE FROM identity_nature_states WHERE org_id='b' AND identity_id='existing-id'; DELETE FROM identities WHERE org_id='b' AND id='existing-id'");
    await admin.query("INSERT INTO identities(id,org_id,name,description) VALUES ('replacement-id','b','批内身份','并发变更说明'); INSERT INTO identity_nature_links(org_id,identity_id,nature_id) VALUES ('b','replacement-id','staff')");
    await assert.rejects(copy.applyBatch({ ...mergeInput,previewToken:freshMerge.previewToken },ref('b')),{code:'config_copy_conflict'});
    assert.equal((await admin.query("SELECT description FROM identities WHERE org_id='b' AND id='replacement-id'"))[0][0].description,'并发变更说明');
    const replacementPreview=await copy.previewBatch(mergeInput,ref('b'));
    await admin.query("UPDATE authorization_organizations SET revision=revision+1 WHERE org_id='b'");
    await assert.rejects(copy.applyBatch({...mergeInput,previewToken:replacementPreview.previewToken},ref('b')),{code:'config_copy_conflict'});
    const finalMerge=await copy.previewBatch(mergeInput,ref('b'));
    await copy.applyBatch({ ...mergeInput,previewToken:finalMerge.previewToken },ref('b'));
    assert.equal((await admin.query("SELECT description FROM identities WHERE org_id='b' AND id='replacement-id'"))[0][0].description,'身份说明');
    checked('身份说明冲突必须明确选择，预览后并发变化拒绝并回滚，再次预览后可成功');
    checked('预览绑定既有身份主键和授权版本，同名重建不能复用旧确认');
    const concurrentInput={ requestId:'concurrent-share',items:[await source('hr.departments','dep-2')],targetOrganizationIds:['outside'] };
    const concurrentShares=await Promise.all([copy.shareBatch(concurrentInput,ref('a')),copy.shareBatch(concurrentInput,ref('a'))]);
    assert.equal(concurrentShares[0].id,concurrentShares[1].id);
    const concurrentId=concurrentShares[0].id;
    await Promise.all([copy.receiveBatch({id:concurrentId,version:1,requestId:'concurrent-receive'},ref('outside')),
      copy.receiveBatch({id:concurrentId,version:1,requestId:'concurrent-receive-again'},ref('outside'))]);
    assert.equal((await admin.query('SELECT COUNT(*) n FROM organization_config_batch_recipients WHERE batch_id=? AND state=?',[concurrentId,'draft']))[0][0].n,1);
    // 两个并发请求谁先持久化并不固定；后续冲突用例必须复用实际保存的请求号。
    const concurrentReceiveRequestId = (await admin.query('SELECT request_id FROM organization_config_batch_recipients WHERE batch_id=? AND org_id=?', [concurrentId, 'outside']))[0][0].request_id;
    assert(['concurrent-receive', 'concurrent-receive-again'].includes(concurrentReceiveRequestId));
    checked('并发重复分享与接收只产生同一个批次和草稿');
    for (const org of ['a','b']) {
      await admin.query('INSERT INTO hr_info(id,name,student_id,org_id) VALUES (?,?,?,?)',['hr-'+org,'复制操作人','test-actor',org]);
      await admin.query('INSERT INTO organization_memberships(id,person_id,org_id,legacy_hr_id) VALUES (?,?,?,?)',['member-'+org,'actor',org,'hr-'+org]);
      await admin.query('INSERT INTO membership_assignments(id,membership_id,org_id,assignment_kind,department_id,identity_id) VALUES (?,?,?,?,?,?)',
        ['job-'+org,'member-'+org,org,org==='a'?'new-nature':'staff',org==='a'?'dep':copiedDepartment,org==='a'?'identity':'replacement-id']);
      await admin.query(`INSERT INTO auth_sessions(id,account_id,openid_hash,context_id,context_type,context_subject_id,
        organization_id,role,token_version,expires_at) VALUES (?,'account','',?,'assignment',?,?,'user',1,UTC_TIMESTAMP()+INTERVAL 1 DAY)`,
      ['ordinary-'+org,'ordinary-context-'+org,'job-'+org,org]);
    }
    const ordinary = org => ({...ref(org),sessionId:'ordinary-'+org,contextId:'ordinary-context-'+org});
    const {normalizePolicy}=require('../src/core/services/authorizationPolicy');
    const {CATALOG}=require('../src/core/services/authorizationCatalog');
    for (const [org,capabilities] of [['a',['hr.departments.read','hr.departments.share']],
      ['b',['hr.departments.receive','hr.workGroups.receive','hr.departments.create']]]) {
      const policy=normalizePolicy({id:'copy-policy-'+org,organizationId:org,effect:'allow',enabled:true,
        subjects:[{kind:'assignments',ids:['job-'+org]}],capabilities,scopes:[{kind:'organization'}],fields:null},CATALOG);
      await admin.query('INSERT INTO authorization_rules(id,org_id,name,policy_json) VALUES (?,?,?,?)',['copy-policy-'+org,org,'逐项复制测试',JSON.stringify(policy)]);
    }
    const countBeforeDeny=(await admin.query('SELECT COUNT(*) n FROM organization_config_batches'))[0][0].n;
    await assert.rejects(copy.shareBatch({...initial,requestId:'partial-deny',items:[initial.items[1],initial.items[0]]},ordinary('a')),{code:'authorization_forbidden'});
    assert.equal((await admin.query('SELECT COUNT(*) n FROM organization_config_batches'))[0][0].n,countBeforeDeny);
    const partialShare=await copy.shareBatch({...initial,requestId:'partial-receive',targetOrganizationIds:['b']},ref('a'));
    await copy.receiveBatch({id:partialShare.id,version:1,requestId:'partial-received'},ordinary('b'));
    const partialDetail=await copy.batchDetail({id:partialShare.id,tab:'drafts'},ordinary('b'));
    await assert.rejects(copy.previewBatch({id:partialShare.id,version:1,items:partialDetail.items.map(item=>({itemId:item.id,references:{}}))},ordinary('b')),{code:'authorization_forbidden'});
    await assert.rejects(copy.prepareBatch({id:partialShare.id},ordinary('b')),{code:'authorization_forbidden'});
    await assert.rejects(copy.copyBatch({id:partialShare.id,version:1,requestId:'direct-partial-deny',items:partialDetail.items.map(item=>({itemId:item.id,references:{}}))},ordinary('b')),{code:'authorization_forbidden'});
    await admin.query("UPDATE authorization_rules SET policy_json=JSON_SET(policy_json,'$.enabled',false) WHERE id='copy-policy-b'");
    await assert.rejects(copy.batchDetail({id:partialShare.id,tab:'drafts'},ordinary('b')),{code:'authorization_forbidden'});
    checked('普通用户逐项分享与创建资格独立复核；部分授权不能整批写入，撤权即拒绝');
    await admin.query("INSERT INTO departments(id,org_id,name,description) VALUES ('dep-3','a','第三部门',''),('dep-4','a','第四部门','')");
    const applyRollbackShare=await copy.shareBatch({requestId:'apply-rollback',items:[await source('hr.departments','dep-3'),await source('hr.departments','dep-4')],targetOrganizationIds:['outside']},ref('a'));
    await copy.receiveBatch({id:applyRollbackShare.id,version:1,requestId:'apply-rollback-receive'},ref('outside'));
    await assert.rejects(copy.receiveBatch({id:applyRollbackShare.id,version:1,requestId:concurrentReceiveRequestId},ref('outside')),{code:'config_copy_conflict'});
    const applyRollbackDetail=await copy.batchDetail({id:applyRollbackShare.id,tab:'drafts'},ref('outside'));
    const applyRollbackInput={id:applyRollbackShare.id,version:1,items:applyRollbackDetail.items.map(item=>({itemId:item.id,references:{}}))};
    const applyRollbackPreview=await copy.previewBatch(applyRollbackInput,ref('outside'));
    await admin.query("INSERT INTO departments(id,org_id,name,description) VALUES ('concurrent-fourth','outside','第四部门','')");
    await assert.rejects(copy.applyBatch({...applyRollbackInput,previewToken:applyRollbackPreview.previewToken},ref('outside')),{code:'config_copy_duplicate'});
    assert.equal((await admin.query("SELECT COUNT(*) n FROM departments WHERE org_id='outside' AND name='第三部门'"))[0][0].n,0);
    await admin.query("DELETE FROM departments WHERE id='concurrent-fourth' AND org_id='outside'");
    const retryPreview=await copy.previewBatch(applyRollbackInput,ref('outside'));
    await copy.applyBatch({...applyRollbackInput,previewToken:retryPreview.previewToken},ref('outside'));
    assert.equal((await admin.query("SELECT COUNT(*) n FROM departments WHERE org_id='outside' AND name IN ('第三部门','第四部门')"))[0][0].n,2);
    checked('预览后后项发生冲突，正式应用整单回滚；消除冲突再操作可成功');
    const pageSource=await source('hr.departments','dep-2');
    const pagePayload=legacyModel.batchSupport.adapter(pageSource.kind).normalize(await legacyModel.batchSupport.adapter(pageSource.kind).source(admin,'a','dep-2'));
    for(let index=0;index<34;index++) {
      const suffix=String(index).padStart(3,'0');
      await admin.query('INSERT INTO organization_config_batches(id,source_org_id,request_id,request_hash,created_by_context_id) VALUES (?,?,?,?,?)',
        ['page-new-'+suffix,'a','page-request-'+suffix,'0'.repeat(64),'context-a']);
      await admin.query('INSERT INTO organization_config_batch_items(id,batch_id,position,kind,source_record_id,payload_json,payload_hash) VALUES (?,?,?,?,?,?,?)',
        ['page-item-'+suffix,'page-new-'+suffix,0,'hr.departments','dep-2',JSON.stringify(pagePayload),pageSource.sourceRevision]);
      await admin.query('INSERT INTO organization_config_batch_recipients(batch_id,org_id) VALUES (?,?)',['page-new-'+suffix,'outside']);
      await admin.query(`INSERT INTO organization_config_shares(id,source_org_id,target_org_id,kind,source_record_id,payload_json,payload_hash,created_by_context_id)
        VALUES (?,?,?,?,?,?,?,?)`,['page-old-'+suffix,'a','outside','hr.departments','dep-2',JSON.stringify(pagePayload),pageSource.sourceRevision,'context-a']);
    }
    const allPageIds=[]; let cursor=''; let pageCount=0;
    do { const page=await copy.batchWorkspace({tab:'incoming',after:cursor},ref('outside')); allPageIds.push(...page.items.map(item=>item.id)); cursor=page.next; pageCount++; } while(cursor);
    const newPageCount=(await admin.query("SELECT COUNT(*) n FROM organization_config_batch_recipients WHERE org_id='outside'"))[0][0].n;
    const oldPageCount=(await admin.query("SELECT COUNT(*) n FROM organization_config_shares WHERE target_org_id='outside'"))[0][0].n;
    assert.equal(allPageIds.length,newPageCount+oldPageCount); assert.equal(new Set(allPageIds).size,allPageIds.length); assert(pageCount>=3);
    checked('超过两页的历史与新批次混合目录无遗漏、无重复');
    for(const org of ['a','b']) {
      await admin.query('INSERT INTO persons(id,name,student_id,normalized_student_id) VALUES (?,?,?,?)',['parallel-person-'+org,'并发操作人'+org,'parallel-'+org,'parallel-'+org]);
      await admin.query('INSERT INTO accounts(id,person_id) VALUES (?,?)',['parallel-account-'+org,'parallel-person-'+org]);
      await admin.query("INSERT INTO admin_grants(id,person_id,org_id,admin_level) VALUES (?,?,'','super_admin')",['parallel-grant-'+org,'parallel-person-'+org]);
      await admin.query(`INSERT INTO auth_sessions(id,account_id,openid_hash,context_id,context_type,context_subject_id,
        organization_id,role,token_version,expires_at) VALUES (?,?,'',?,'admin',?,?,'admin',1,UTC_TIMESTAMP()+INTERVAL 1 DAY)`,
      ['parallel-session-'+org,'parallel-account-'+org,'parallel-context-'+org,'parallel-grant-'+org,org]);
      await admin.query('INSERT INTO departments(id,org_id,name,description) VALUES (?,?,?,?)',['parallel-dep-'+org,org,'双向部门'+org,'']);
    }
    const parallelRef=org=>({accountId:'parallel-account-'+org,personId:'parallel-person-'+org,sessionId:'parallel-session-'+org,
      contextId:'parallel-context-'+org,organizationId:org});
    async function concurrentAtOrganizationLocks(actions) {
      const original=pool.withTransaction;
      const connectionIds=new Set();
      let arrivals=0,release,timeout;
      const barrier=new Promise((resolve,reject)=>{ release=resolve; timeout=setTimeout(()=>reject(new Error('copy_lock_barrier_timeout')),5000); });
      pool.withTransaction=work=>original(async connection=>{
        const query=connection.query.bind(connection);
        const lockedOrganizations=[];
        let lockedAccount=false;
        const wrapped=new Proxy(connection,{get(target,key){
          if(key==='query') return async (sql,args)=>{
            if(sql==='SELECT id FROM organizations WHERE id=? FOR UPDATE') lockedOrganizations.push(args[0]);
            if(sql==='SELECT id FROM accounts WHERE id=? FOR UPDATE') {
              assert.deepEqual(lockedOrganizations,['a','b'],'双向复制均须先锁定两个组织，再锁定账号');
              lockedAccount=true;
            }
            if(sql==='SELECT id FROM organizations WHERE id IN (?) ORDER BY id') {
              connectionIds.add((await query('SELECT CONNECTION_ID() AS id'))[0][0].id);
              if(++arrivals===actions.length) release();
              await barrier;
            }
            return query(sql,args);
          };
          const value=target[key]; return typeof value==='function'?value.bind(target):value;
        }});
        const result=await work(wrapped);
        assert(lockedAccount,'分享和复制均保留账号锁');
        return result;
      });
      try {
        const result=await Promise.allSettled(actions.map(action=>action()));
        assert.equal(connectionIds.size,actions.length,'必须使用两个实际MySQL连接');
        return result;
      } finally {clearTimeout(timeout);pool.withTransaction=original;}
    }
    const mutualInputs=await Promise.all(['a','b'].map(async org=>({requestId:'mutual-'+org,
      items:[await source('hr.departments','parallel-dep-'+org,org)],targetOrganizationIds:[org==='a'?'b':'a']})));
    const mutualShared=await concurrentAtOrganizationLocks(['a','b'].map((org,index)=>()=>copy.shareBatch(mutualInputs[index],parallelRef(org))));
    assert(mutualShared.every(result=>result.status==='fulfilled'),JSON.stringify(mutualShared));
    const mutualIds=mutualShared.map(result=>result.value.id);
    const mutualReceived=await concurrentAtOrganizationLocks(['b','a'].map((org,index)=>()=>copy.receiveBatch({id:mutualIds[index],version:1,requestId:'mutual-receive-'+org},parallelRef(org))));
    assert(mutualReceived.every(result=>result.status==='fulfilled'),JSON.stringify(mutualReceived));
    const mutualApplyInputs=await Promise.all(['b','a'].map(async(org,index)=>{
      const data=await copy.batchDetail({id:mutualIds[index],tab:'drafts'},parallelRef(org));
      return{id:mutualIds[index],version:1,items:data.items.map(item=>({itemId:item.id,references:{}}))};
    }));
    const mutualPreviews=await concurrentAtOrganizationLocks(['b','a'].map((org,index)=>()=>copy.previewBatch(mutualApplyInputs[index],parallelRef(org))));
    assert(mutualPreviews.every(result=>result.status==='fulfilled'),JSON.stringify(mutualPreviews));
    const mutualApplied=await concurrentAtOrganizationLocks(['b','a'].map((org,index)=>()=>copy.applyBatch({...mutualApplyInputs[index],previewToken:mutualPreviews[index].value.previewToken},parallelRef(org))));
    assert(mutualApplied.every(result=>result.status==='fulfilled'),JSON.stringify(mutualApplied));
    assert.equal((await admin.query("SELECT COUNT(*) n FROM departments WHERE (org_id='a' AND name='双向部门b') OR (org_id='b' AND name='双向部门a')"))[0][0].n,2);
    checked('两个不同账号、两个MySQL连接同步开始双向分享/接收/预览/应用，全部完成且回读正确');
    const legacyMutual=await concurrentAtOrganizationLocks(['a','b'].map(org=>()=>copy.share({kind:'hr.departments',sourceRecordId:'parallel-dep-'+org,targetOrganizationId:org==='a'?'b':'a'},parallelRef(org))));
    assert(legacyMutual.every(result=>result.status==='fulfilled'),JSON.stringify(legacyMutual));
    const legacyMutualReceive=await concurrentAtOrganizationLocks(['b','a'].map((org,index)=>()=>copy.receive({shareId:legacyMutual[index].value.id,shareVersion:1,requestId:'legacy-mutual-'+org},parallelRef(org))));
    assert(legacyMutualReceive.every(result=>result.status==='fulfilled'),JSON.stringify(legacyMutualReceive));
    checked('旧客户端的双向分享与接收同样使用统一锁顺序');
    await require('./helpers/organizationCopyDirect')({ admin, copy, source, ref, post, checked });
    await require('./helpers/organizationCopyPageHttp')(post, admin);
    checked('生产小程序页面生成两配置两组织参数，经真实HTTP/权限服务/单次复制事务成功并回读');
    await admin.query("UPDATE accounts SET status='frozen' WHERE id='account'");
    await assert.rejects(copy.batchDetail({ id: identityShare.id, tab:'drafts' }, ref('c')), { code:'authorization_forbidden' });
    checked('账户冻结后真实权限检查立即拒绝读取');
    process.stdout.write('organizationConfigBatchIntegration: ' + checks + ' groups passed\n');
  } finally {
    if (httpServer) await new Promise(resolve => httpServer.close(resolve));
    if (pool) await pool.end();
    await admin.query('DROP DATABASE IF EXISTS ??', [database]);
    await admin.query("DROP USER IF EXISTS ?@'%'", [username]);
    await admin.end();
  }
}
run().catch(error => { console.error(error); process.exitCode = 1; });
