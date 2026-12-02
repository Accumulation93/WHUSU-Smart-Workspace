'use strict';

const assert = require('node:assert/strict');

module.exports = async function organizationCopyDirect({ admin, copy, source, ref, post, checked }) {
  await admin.query(`INSERT INTO departments(id,org_id,name,description) VALUES ('direct-dep','a','直接复制部门',''),('direct-later','a','直接复制后项','');
    INSERT INTO work_groups(id,org_id,name,description,department_id) VALUES ('direct-group','a','直接复制职能组','','direct-dep');
    INSERT INTO assignment_natures(id,org_id,name,description) VALUES ('direct-nature','a','直接复制性质','');
    INSERT INTO identities(id,org_id,name,description) VALUES ('direct-identity','a','直接复制身份','');
    INSERT INTO identity_nature_links(org_id,identity_id,nature_id) VALUES ('a','direct-identity','direct-nature');`);
  const shared = await copy.shareBatch({ requestId: 'direct-share', items: [await source('hr.workGroups', 'direct-group'),
    await source('hr.identities', 'direct-identity'), await source('hr.departments', 'direct-dep'),
    await source('hr.assignmentNatures', 'direct-nature')], targetOrganizationIds: ['b', 'c'] }, ref('a'));
  const prepared = await post('prepareOrganizationConfigurationBatch', { id: shared.id }, 'b');
  assert.equal(prepared.batch.state, 'available');
  assert.equal(prepared.editors.length, 4);
  assert.equal((await admin.query('SELECT state FROM organization_config_batch_recipients WHERE batch_id=? AND org_id=?', [shared.id, 'b']))[0][0].state, 'available');
  assert.equal((await admin.query("SELECT COUNT(*) n FROM departments WHERE org_id='b' AND name='直接复制部门'"))[0][0].n, 0);
  const input = { id: shared.id, version: prepared.batch.version, requestId: 'direct-copy',
    items: prepared.editors.map(editor => ({ itemId: editor.itemId, references: editor.references })) };
  const groupItem = prepared.batch.items.find(item => item.kind === 'hr.workGroups');
  const departmentItem = prepared.batch.items.find(item => item.kind === 'hr.departments');
  assert.equal(input.items.find(item => item.itemId === groupItem.id).references.departmentId, 'batch:' + departmentItem.id);
  const copied = await post('copyOrganizationConfigurationBatch', input, 'b');
  assert.equal(copied.state, 'applied');
  const [groups] = await admin.query('SELECT department_id FROM work_groups WHERE org_id=? AND id=?', ['b', copied.resultIds[groupItem.id]]);
  assert.equal(groups[0].department_id, copied.resultIds[departmentItem.id]);
  const identityItem = prepared.batch.items.find(item => item.kind === 'hr.identities');
  const natureItem = prepared.batch.items.find(item => item.kind === 'hr.assignmentNatures');
  assert.equal((await admin.query('SELECT nature_id FROM identity_nature_links WHERE org_id=? AND identity_id=?', ['b', copied.resultIds[identityItem.id]]))[0][0].nature_id, copied.resultIds[natureItem.id]);
  assert.deepEqual((await copy.copyBatch(input, ref('b'))).resultIds, copied.resultIds);
  assert.equal((await admin.query('SELECT state FROM organization_config_batch_recipients WHERE batch_id=? AND org_id=?', [shared.id, 'c']))[0][0].state, 'available');
  assert((await copy.batchWorkspace({ tab: 'incoming' }, ref('b'))).items.some(item => item.id === shared.id && item.state === 'applied'));
  checked('直接复制一次事务创建四类素材及批内关联，准备零写入、重复请求不新增、另一接收组织保持未复制');

  await copy.receiveBatch({ id: shared.id, version: 1, requestId: 'direct-old-receive' }, ref('c'));
  assert((await copy.batchWorkspace({ tab: 'incoming' }, ref('c'))).items.some(item => item.id === shared.id && item.state === 'draft'));
  await assert.rejects(copy.copyBatch({ ...input, requestId: 'direct-wrong-org' }, ref('outside')), { code: 'config_copy_missing' });
  const changed = JSON.parse(JSON.stringify(input));
  changed.requestId = 'direct-invalid-map'; changed.items.find(item => item.itemId === groupItem.id).references.departmentId = 'dep';
  await assert.rejects(copy.copyBatch(changed, ref('c')), { code: 'config_copy_reference' });
  assert.equal((await admin.query("SELECT COUNT(*) n FROM departments WHERE org_id='c' AND name='直接复制部门'"))[0][0].n, 0);
  await copy.copyBatch({ ...input, requestId: 'direct-old-draft-copy' }, ref('c'));
  checked('旧批次草稿在接收列表直接复制；越组织和篡改自动关联整批拒绝，错误后可重新成功');

  const duplicateShare = await copy.shareBatch({ requestId: 'direct-duplicate-share', items: [await source('hr.departments', 'direct-later'),
    await source('hr.identities', 'direct-identity')], targetOrganizationIds: ['b'] }, ref('a'));
  const duplicatePrepared = await copy.prepareBatch({ id: duplicateShare.id }, ref('b'));
  const duplicateInput = { id: duplicateShare.id, version: 1, requestId: 'direct-duplicate-copy', items: duplicatePrepared.editors.map(editor => ({ itemId: editor.itemId,
    references: editor.itemId === duplicatePrepared.batch.items.find(item => item.kind === 'hr.identities').id
      ? { natureIds: ['staff'], natureMapping: { 'direct-nature': 'staff' } } : editor.references })) };
  await assert.rejects(copy.copyBatch(duplicateInput, ref('b')), error => error.code === 'config_copy_duplicate'
    && error.copyItem.kind === 'hr.identities' && error.copyItem.name === '直接复制身份');
  assert.equal((await admin.query("SELECT COUNT(*) n FROM departments WHERE org_id='b' AND name='直接复制后项'"))[0][0].n, 0);
  assert.equal((await admin.query('SELECT COUNT(*) n FROM identity_nature_links WHERE org_id=? AND identity_id=? AND nature_id=?', ['b', copied.resultIds[identityItem.id], 'staff']))[0][0].n, 0);
  checked('后续同名身份冲突整批回滚，不修改既有性质与授权关系');

  for (const [suffix, receiveFirst] of [['fresh', false], ['draft', true]]) {
    await admin.query('INSERT INTO departments(id,org_id,name,description) VALUES (?,?,?,?)', ['direct-legacy-' + suffix, 'a', '直接旧分享' + suffix, '']);
    const old = await copy.share({ kind: 'hr.departments', sourceRecordId: 'direct-legacy-' + suffix, targetOrganizationId: 'c' }, ref('a'));
    if (receiveFirst) await copy.receiveBatch({ id: old.id, version: 1, requestId: 'direct-legacy-receive', legacy: true }, ref('c'));
    const preparedOld = await copy.prepareBatch({ id: old.id, legacy: true }, ref('c'));
    assert.equal(preparedOld.batch.id, old.id);
    assert.equal(preparedOld.batch.items[0].id, old.id);
    const oldInput = { id: old.id, version: 1, legacy: true, requestId: 'direct-legacy-copy-' + suffix, items: [{ itemId: old.id, references: {} }] };
    const oldCopied = await copy.copyBatch(oldInput, ref('c'));
    assert.deepEqual((await copy.copyBatch(oldInput, ref('c'))).resultIds, oldCopied.resultIds);
    const listed = (await copy.batchWorkspace({ tab: 'incoming' }, ref('c'))).items.find(item => item.id === old.id);
    assert.equal(listed.state, 'applied'); assert.equal(listed.items[0].resultId, oldCopied.resultIds[old.id]);
  }
  checked('历史单项分享与已有旧草稿都按分享ID直接复制，列表回读普通素材且重复请求不新增');

  const adapters = require('../../src/core/models/organizationConfigCopy').batchSupport;
  await admin.query("INSERT INTO venues(id,name) VALUES ('direct-venue-source','直接来源场地'),('direct-venue-target','直接目标场地'); INSERT INTO venue_open_rules(id,venue_id,name,cycle_type,cycle_values,time_start,time_end) VALUES ('direct-open','direct-venue-source','直接开放','daily','[]','09:00','18:00')");
  const audience = [{ type: 'scope', departmentIds: ['ref-department'] }];
  const rule = { name: '直接日程规则', enabled: true, audience, targets: [{ type: 'self' }], actions: ['assign'], fieldIds: [] };
  const ruleId = await adapters.adapter('calendar.rules').create(admin, 'a', { rule, references: [{ token: 'ref-department', kind: 'departmentIds', label: '直接复制部门', fieldType: '' }] }, { 'ref-department': 'direct-dep' });
  const auditId = await adapters.adapter('audit.templates').create(admin, 'a', { name: '直接审核模板', description: '', references: [],
    starterConditions: [{ conditionType: 'identity_scope', natureIds: null, departmentScope: 'all', identityScope: 'all', workGroupScope: 'all' }],
    steps: [{ name: '本人确认', actionType: 'pass', allowApproverDesignation: false, conditions: [{ conditionType: 'submitter', natureIds: null }] }] }, {}, ref('a'));
  const activeShare = await copy.shareBatch({ requestId: 'direct-active-share', items: [await source('calendar.rules', ruleId),
    await source('audit.templates', auditId), await source('venue.openRules', 'direct-open')], targetOrganizationIds: ['c'] }, ref('a'));
  const activePrepared = await copy.prepareBatch({ id: activeShare.id }, ref('c'));
  const activeInput = { id: activeShare.id, version: 1, requestId: 'direct-active-copy', items: activePrepared.editors.map(editor => {
    const item = activePrepared.batch.items.find(row => row.id === editor.itemId);
    const references = item.kind === 'calendar.rules' ? { [editor.candidates.references[0].token]: copied.resultIds[departmentItem.id] }
      : item.kind === 'venue.openRules' ? { venueId: 'direct-venue-target' } : {};
    return { itemId: editor.itemId, references };
  }) };
  await assert.rejects(copy.copyBatch(activeInput, ref('c')), { code: 'config_copy_reference' });
  const cDepartment = (await admin.query("SELECT id FROM departments WHERE org_id='c' AND name='直接复制部门'"))[0][0].id;
  activeInput.items.find(item => activePrepared.batch.items.find(row => row.id === item.itemId).kind === 'calendar.rules').references = { [activePrepared.editors.find(editor => editor.candidates.references.some(value => value.kind === 'department')).candidates.references[0].token]: cDepartment };
  const activeCopied = await post('copyOrganizationConfigurationBatch', activeInput, 'c');
  for (const [kind, table, column] of [['calendar.rules', 'calendar_rules', 'enabled'], ['audit.templates', 'audit_flow_templates', 'is_active'], ['venue.openRules', 'venue_open_rules', 'is_active']]) {
    const item = activePrepared.batch.items.find(row => row.kind === kind);
    assert.equal((await admin.query('SELECT ?? AS active FROM ?? WHERE id=?', [column, table, activeCopied.resultIds[item.id]]))[0][0].active, 1);
  }
  checked('规则、审核模板与场地时间按普通新建状态生效，无额外启用；跨组织映射失败整批回滚');

  await admin.query(`INSERT INTO authorization_schemes(id,org_id,name,draft_capabilities_json,published_version) VALUES ('direct-role','a','直接复制权限角色','["venue.bookings.read"]',1);
    INSERT INTO authorization_scheme_versions(id,org_id,scheme_id,version,capabilities_json,actor_context_id) VALUES ('direct-role-v1','a','direct-role',1,'["venue.bookings.read"]','context-a');`);
  const roleShare = await copy.shareBatch({ requestId: 'direct-role-share', items: [await source('authorization.schemes', 'direct-role')], targetOrganizationIds: ['c'] }, ref('a'));
  const rolePrepared = await copy.prepareBatch({ id: roleShare.id }, ref('c'));
  const ruleCount = (await admin.query("SELECT COUNT(*) n FROM authorization_rules WHERE org_id='c'"))[0][0].n;
  const roleResult = await copy.copyBatch({ id: roleShare.id, version: 1, requestId: 'direct-role-copy', items: rolePrepared.editors.map(editor => ({ itemId: editor.itemId, references: editor.references })) }, ref('c'));
  const [roles] = await admin.query('SELECT name,published_version FROM authorization_schemes WHERE id=? AND org_id=?', [roleResult.resultIds[rolePrepared.batch.items[0].id], 'c']);
  assert.equal(roles[0].name, '直接复制权限角色'); assert.equal(roles[0].published_version, 0);
  assert.equal((await admin.query("SELECT COUNT(*) n FROM authorization_rules WHERE org_id='c'"))[0][0].n, ruleCount);
  checked('权限角色复制后是权限中心正常新建草稿，不自动发布或创建分配');

  await admin.query("INSERT INTO identities(id,org_id,name,description) VALUES ('direct-empty-nature','a','来源未配性质身份','')");
  const emptyNature = await copy.shareBatch({ requestId: 'direct-empty-nature-share', items: [await source('hr.identities', 'direct-empty-nature')], targetOrganizationIds: ['c'] }, ref('a'));
  const emptyPrepared = await copy.prepareBatch({ id: emptyNature.id }, ref('c'));
  assert.equal(emptyPrepared.editors[0].candidates.requiresNatureSelection, true);
  await assert.rejects(copy.copyBatch({ id: emptyNature.id, version: 1, requestId: 'direct-empty-nature-copy', items: [{ itemId: emptyPrepared.batch.items[0].id, references: emptyPrepared.editors[0].references }] }, ref('c')), { code: 'identity_natures_required' });
  assert.equal((await admin.query("SELECT COUNT(*) n FROM identities WHERE org_id='c' AND name='来源未配性质身份'"))[0][0].n, 0);
  checked('来源身份缺少性质时保留普通新建必需选择，不创建无法正常任职的空关联身份');
};
