'use strict';

const assert = require('node:assert/strict');
const express = require('express');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { CATALOG } = require('../../src/core/services/authorizationCatalog');
const seedHistoricalBusinessRule = require('./seedHistoricalBusinessAuthorizationRule');

module.exports = async function scoringRuleAuthorizationCases(pool, orgStorage, fixture) {
  const { reference, policy, model, guard, read } = fixture;
  await pool.query("INSERT INTO score_activities(id,name,org_id) VALUES ('rule-activity','规则授权活动','submit-a')");
  await pool.query("INSERT INTO score_question_templates(id,name,org_id) VALUES ('rule-template','规则授权模板','submit-a')");
  await pool.query("INSERT INTO departments(id,name,org_id) VALUES ('rule-other-department','其他部门','submit-a')");
  const app = express();
  app.use(express.json());
  app.use((req, res, next) => {
    const actor = req.headers['x-test-actor'] ? JSON.parse(req.headers['x-test-actor']) : { ...reference, assignmentId: 'audit-assignment', membershipId: 'audit-member', legacyHrId: 'audit-hr' };
    req.authAccount = { id: actor.accountId, personId: actor.personId };
    req.authSession = { id: actor.sessionId };
    req.authContext = { role: 'user', personId: actor.personId, organizationId: actor.organizationId,
      contextId: actor.contextId, assignmentId: actor.assignmentId, membershipId: actor.membershipId, legacyHrId: actor.legacyHrId };
    req.logger = { error() {} };
    orgStorage.run(actor.organizationId, next);
  });
  app.use(require('../../src/middleware/adminPermission').adminPermissionMiddleware);
  // 使用独立的未适配测试入口，避免业务完成接入后把正确放行误判为回归。
  const routeRules = require('../../src/core/services/adminPermissions').ROUTE_RULES;
  routeRules.set('/unadaptedAuthorizationFixture', { anyOf: ['venue.approvals'], allowUserRole: true });
  app.post('/unadaptedAuthorizationFixture', (_req, res) => res.json({ status: 'unexpected_legacy_fallback' }));
  app.use(require('../../src/modules/scoring/routes/templates'));
  app.use(require('../../src/modules/scoring/routes/rules'));
  app.use(require('../../src/modules/scoring/routes/activities'));
  app.use(require('../../src/modules/scoring/routes/publications'));
  app.use(require('../../src/modules/scoring/routes/scoring'));
  app.use(require('../../src/modules/scoring/routes/results'));
  const server = app.listen(0, '127.0.0.1');
  await new Promise(resolve => server.once('listening', resolve));
  async function post(name, body = {}, actor, expectedHttpStatus) {
    const response = await fetch('http://127.0.0.1:' + server.address().port + '/' + name,
      { method: 'POST', headers: { 'Content-Type': 'application/json', ...(actor ? { 'X-Test-Actor': JSON.stringify(actor) } : {}) }, body: JSON.stringify(body) });
    const payload = await response.json();
    if (expectedHttpStatus !== undefined) assert.equal(response.status, expectedHttpStatus, JSON.stringify(payload));
    return payload;
  }
  async function grant(name, capabilities, scopes = [{ kind: 'organization' }], effect = 'allow') {
    const nextPolicy = { ...policy, capabilities, scopes, effect };
    if (capabilities.some(key => CATALOG.get(key)?.businessOnly)) {
      return seedHistoricalBusinessRule(pool, { name, policy: nextPolicy, model, guard, read });
    }
    return model.saveRule({ name, policy: nextPolicy, expectedRevision: (await read()).revision }, 'submit-a', guard);
  }
  async function revoke(rule) {
    return model.deleteRules({ rules: [{ id: rule.id, version: rule.version }], expectedRevision: (await read()).revision }, 'submit-a', guard);
  }
  const form = { activityId: 'rule-activity', scorerDepartmentId: 'audit-department', scorerIdentityId: 'audit-identity',
    allowSelfAssessment: true, clauses: [{ scopeType: 'all_people', requireAllComplete: false,
      templateConfigs: [{ templateId: 'rule-template', weight: 1, sortOrder: 1, calculationMethod: 'weighted_average' }] }] };
  try {
    await require('./scoringObjectSubmissionCases')({ pool, post, grant, revoke, reference });
    await require('./scoringTemplateNotesCases')({ pool, post, grant, revoke, reference });
    assert.deepEqual((await post('listRateRules', {})).configurationCandidates, { departments: [], identities: [], templates: [] });
    assert.equal((await post('unadaptedAuthorizationFixture')).status, 'forbidden', '新授权启用后，尚未接入的旧入口不得回退放行');
    await pool.query("UPDATE score_activities SET is_current=1,description='当前活动说明' WHERE id='rule-activity'");
    await pool.query("INSERT INTO score_activities(id,name,org_id) VALUES ('published-activity','已公示历史活动','submit-a')");
    await pool.query("INSERT INTO result_publications(id,activity_id,is_published,org_id,published_at) VALUES ('published-result','published-activity',1,'submit-a',UTC_TIMESTAMP())");
    await pool.query("INSERT INTO pub_view_rules(id,publication_id,grantee_department_id,grantee_identity_id,org_id) VALUES ('published-view','published-result','audit-department','audit-identity','submit-a')");
    await pool.query("INSERT INTO pub_view_rule_clauses(id,rule_id,scope_type,target_identity_id,org_id) VALUES ('published-view-clause','published-view','all_people','audit-identity','submit-a')");
    await pool.query("INSERT INTO score_activities(id,name,org_id) VALUES ('published-other','其他公示历史活动','submit-a')");
    await pool.query("INSERT INTO result_publications(id,activity_id,is_published,org_id,published_at) VALUES ('published-other-result','published-other',1,'submit-a',DATE_ADD(UTC_TIMESTAMP(), INTERVAL 1 DAY))");
    await pool.query("INSERT INTO pub_view_rules(id,publication_id,grantee_department_id,grantee_identity_id,org_id) VALUES ('published-other-view','published-other-result','rule-other-department','audit-identity','submit-a')");
    await pool.query("INSERT INTO pub_view_rule_clauses(id,rule_id,scope_type,target_identity_id,org_id) VALUES ('published-other-clause','published-other-view','all_people','audit-identity','submit-a')");
    assert.equal((await post('getCurrentScoreActivity')).activity.id, 'rule-activity');
    assert.deepEqual((await post('listScoreActivities')).list, []);
    assert.deepEqual((await post('listScorePublicationActivities')).list, []);
    assert.equal((await post('getLatestPublishedScoreActivity')).activity.id, 'published-activity');
    assert.equal((await post('saveScoreActivity', { name: '不应新增' })).status, 'forbidden');
    const hideDescription = await seedHistoricalBusinessRule(pool, { name: '隐藏活动说明', policy: { ...policy, effect: 'deny',
      capabilities: ['scoring.currentActivity.read'], fields: ['description'] }, model, guard, read });
    const current = (await post('getCurrentScoreActivity')).activity;
    assert.equal(current.id, 'rule-activity');
    assert.equal(current.description, undefined);
    assert.equal(current.name, '规则授权活动');
    await revoke(hideDescription);
    const blockCurrent = await grant('禁止当前活动读取', ['scoring.currentActivity.read'], [{ kind: 'organization' }], 'deny');
    assert.equal((await post('getCurrentScoreActivity')).activity, null);
    assert.equal((await post('getLatestPublishedScoreActivity')).activity.id, 'published-activity');
    await revoke(blockCurrent);
    const blockPublished = await grant('禁止历史活动入口读取', ['scoring.latestPublishedActivity.read'], [{ kind: 'organization' }], 'deny');
    assert.equal((await post('getLatestPublishedScoreActivity')).activity, null);
    await revoke(blockPublished);
    assert.equal((await post('saveResultPublication', { activityId: 'rule-activity', isPublished: false })).status, 'forbidden');
    const createPublication = await grant('创建公示配置', ['scoring.publications.create']);
    assert.deepEqual((await post('listScorePublicationActivities')).list, [
      { id: 'rule-activity', name: '规则授权活动', targetKind: 'person', canOpen: false, canCreate: true, canExport: false }
    ]);
    assert.deepEqual((await post('listScoreActivities')).list, []);
    assert.equal((await post('getMeritListSummary', { activityId: 'rule-activity' })).status, 'forbidden');
    assert.equal((await post('exportMeritListSummary', { activityId: 'rule-activity' })).status, 'forbidden');
    assert.equal((await post('getResultPublication', { activityId: 'rule-activity' })).publication, null);
    const publication = await post('saveResultPublication', { activityId: 'rule-activity', isPublished: false });
    assert.equal(publication.status, 'success', JSON.stringify(publication));
    assert.deepEqual((await post('listScorePublicationActivities')).list, []);
    const publicationId = publication.publication.id;
    assert.equal((await post('getResultPublication', { activityId: 'rule-activity' })).status, 'forbidden');
    const readPublication = await grant('读取指定公示', ['scoring.publications.read'], [{ kind: 'records', ids: [publicationId] }]);
    const readBack = await post('getResultPublication', { activityId: 'rule-activity' });
    assert(readBack.configurationCandidates.departments.some(item => item.id === 'audit-department'));
    assert(readBack.configurationCandidates.identities.some(item => item.id === 'audit-identity'));
    assert(readBack.assignmentCandidates.every(item => !Object.hasOwn(item, 'studentId') && !Object.hasOwn(item, 'personId') && !Object.hasOwn(item, 'targetHrId')));
    assert.equal(readBack.status, 'success', JSON.stringify(readBack));
    assert.equal(readBack.publication.id, publicationId);
    assert.equal(readBack.publication.isPublished, false);
    assert.deepEqual(readBack.access, { update: false, delete: false, export: false });
    assert.equal((await post('getResultPublication', { activityId: 'published-activity' })).status, 'forbidden');
    assert.equal((await pool.query('SELECT is_published FROM result_publications WHERE id=?', [publicationId]))[0][0].is_published, 0);
    assert.equal((await post('saveResultPublication', { activityId: 'rule-activity', isPublished: true })).status, 'forbidden');
    for (const kind of ['View', 'Merit']) {
      assert.equal((await post('generatePub' + kind + 'Rules', { publicationId })).status, 'forbidden');
      assert.equal((await post('savePub' + kind + 'Rule', { publicationId })).status, 'forbidden');
    }
    await revoke(createPublication);
    const updatePublication = await grant('维护指定公示', ['scoring.publications.update'], [{ kind: 'records', ids: [publicationId] }]);
    const deletePublicationRules = await grant('删除指定公示规则', ['scoring.publications.delete'], [{ kind: 'records', ids: [publicationId] }]);
    const readOtherPublication = await grant('仅查看另一份公示', ['scoring.publications.read'], [{ kind: 'records', ids: ['published-result'] }]);
    assert.deepEqual((await post('getResultPublication', { activityId: 'rule-activity' })).access, { update: true, delete: true, export: false });
    assert.deepEqual((await post('getResultPublication', { activityId: 'published-activity' })).access, { update: false, delete: false, export: false });
    await revoke(readOtherPublication);
    for (const kind of ['View', 'Merit']) {
      const ruleForm = { publicationId, granteeDepartmentId: 'audit-department', granteeIdentityId: 'audit-identity',
        clauses: [{ scopeType: 'same_department_identity', targetIdentityId: 'audit-identity', displayMode: 'score', quotaLimit: 1 }] };
      let prerequisite;
      if (kind === 'Merit') {
        prerequisite = await post('batchSavePubViewRules', { rules: [ruleForm, { ...ruleForm, granteeDepartmentId: 'rule-other-department' }] });
        assert.equal(prerequisite.status, 'success', JSON.stringify(prerequisite));
      }
      const made = await post('savePub' + kind + 'Rule', ruleForm);
      assert.equal(made.status, 'success', JSON.stringify(made));
      const batch = await post('batchSavePub' + kind + 'Rules', { rules: [{ ...ruleForm, granteeDepartmentId: 'rule-other-department' }] });
      assert.equal(batch.status, 'success', JSON.stringify(batch));
      const listKey = kind === 'View' ? 'viewRules' : 'meritRules';
      assert.equal((await post('getResultPublication', { activityId: 'rule-activity' }))[listKey].length, 2);
      await pool.query("INSERT IGNORE INTO identity_nature_links(org_id,identity_id,nature_id) VALUES ('submit-a','audit-identity','staff')");
      const scoped = { ...ruleForm, id: made.id, natureIds: ['staff'], clauses: ruleForm.clauses.map(clause => ({ ...clause, natureIds: ['staff'] })) };
      assert.equal((await post('savePub' + kind + 'Rule', scoped)).status, 'success');
      let savedRule = (await post('getResultPublication', { activityId: 'rule-activity' }))[listKey].find(rule => rule.id === made.id);
      assert.deepEqual(savedRule.natureIds, ['staff']);
      assert.deepEqual(savedRule.clauses[0].natureIds, ['staff']);
      assert.equal((await post('savePub' + kind + 'Rule', { ...ruleForm, id: made.id })).status, 'success');
      savedRule = (await post('getResultPublication', { activityId: 'rule-activity' }))[listKey].find(rule => rule.id === made.id);
      assert.deepEqual(savedRule.natureIds, ['staff']);
      assert.deepEqual(savedRule.clauses[0].natureIds, ['staff']);
      const rejectedNature = await post('savePub' + kind + 'Rule', { ...scoped, clauses: [...scoped.clauses, { ...scoped.clauses[0], scopeType: 'all_people', targetIdentityId: '', natureIds: ['missing-nature'] }] });
      assert.notEqual(rejectedNature.status, 'success');
      assert.deepEqual((await post('getResultPublication', { activityId: 'rule-activity' }))[listKey].find(rule => rule.id === made.id), savedRule);
      if (kind === 'Merit') {
        const clause = (await pool.query('SELECT id FROM pub_merit_rule_clauses WHERE rule_id=?', [made.id]))[0][0];
        const designationForm = { publicationId, clauseIds: [clause.id], designationAssignmentIds: ['audit-assignment'] };
        const savedDesignation = await post('saveMeritListDesignations', designationForm);
        assert.equal(savedDesignation.status, 'success', JSON.stringify(savedDesignation));
        const storedDesignation = (await pool.query('SELECT * FROM merit_list_designations WHERE clause_id=?', [clause.id]))[0][0];
        assert.equal(storedDesignation.designated_by_person_id, reference.personId);
        assert.equal(storedDesignation.designated_by_assignment_id, 'audit-assignment');
        const designator = typeof storedDesignation.designated_by_context_snapshot === 'string'
          ? JSON.parse(storedDesignation.designated_by_context_snapshot) : storedDesignation.designated_by_context_snapshot;
        assert.equal(designator.role, 'user');
        assert.equal(designator.assignmentId, 'audit-assignment');
        assert(designator.name);
        assert.equal((await post('getMeritListSummary', { activityId: 'rule-activity' })).groups.flatMap(group => group.members).length, 1);
        assert.equal((await post('saveMeritListDesignations', { ...designationForm,
          designationAssignmentIds: ['audit-assignment', 'unknown-assignment'] })).status, 'invalid_hr');
        assert.equal((await post('saveMeritListDesignations', { ...designationForm, clauseIds: [clause.id, 'unknown-clause'] })).status, 'invalid_params');
        assert.equal((await post('saveMeritListDesignations', { ...designationForm, publicationId: 'published-result' })).status, 'forbidden');
        const denyDesignation = await grant('禁止修改评优名单', ['scoring.publications.update'], [{ kind: 'records', ids: [publicationId] }], 'deny');
        assert.equal((await post('saveMeritListDesignations', { ...designationForm, designationAssignmentIds: [] })).status, 'forbidden');
        await revoke(denyDesignation);
        assert.equal((await pool.query('SELECT id FROM merit_list_designations WHERE clause_id=?', [clause.id]))[0][0].id, storedDesignation.id);
        assert.equal((await post('saveMeritListDesignations', { ...designationForm, designationAssignmentIds: [] })).status, 'success');
        assert.equal((await pool.query('SELECT id FROM merit_list_designations WHERE clause_id=?', [clause.id]))[0].length, 0);
        assert.equal((await post('saveResultPublication', { activityId: 'rule-activity', isPublished: true })).status, 'success');
        assert.equal((await post('getPublicResults', { activityId: 'rule-activity' })).status, 'success');
        const denyPublic = await grant('禁止读取公示结果', ['scoring.publishedResults.read'], [{ kind: 'records', ids: [publicationId] }], 'deny');
        assert.equal((await post('getPublicResults', { activityId: 'rule-activity' })).status, 'forbidden');
        await revoke(denyPublic);
        assert.equal((await post('getPublicResults', { activityId: 'rule-activity' })).status, 'success');
        assert.equal((await post('getPublicMeritList', { activityId: 'rule-activity' })).canDesignate, true);
        const denyPublicMerit = await grant('禁止查看评优', ['scoring.meritSelections.read'], [{ kind: 'records', ids: [publicationId] }], 'deny');
        assert.equal((await post('getPublicMeritList', { activityId: 'rule-activity' })).status, 'forbidden');
        await revoke(denyPublicMerit);
        const denySubmit = await grant('禁止普通端指定评优', ['scoring.meritSelections.update'], [{ kind: 'records', ids: [publicationId] }], 'deny');
        assert.equal((await post('getPublicMeritList', { activityId: 'rule-activity' })).canDesignate, false);
        assert.equal((await post('submitMeritListDesignations', designationForm)).status, 'forbidden');
        assert.equal((await pool.query('SELECT id FROM merit_list_designations WHERE clause_id=?', [clause.id]))[0].length, 0);
        await revoke(denySubmit);
        const publicSaved = await post('submitMeritListDesignations', designationForm);
        assert.equal(publicSaved.status, 'success', JSON.stringify(publicSaved));
        assert.equal((await post('getPublicMeritList', { activityId: 'rule-activity' })).meritList.length, 1);
        assert.equal((await pool.query('SELECT designated_by_assignment_id FROM merit_list_designations WHERE clause_id=?', [clause.id]))[0][0].designated_by_assignment_id, 'audit-assignment');
        await pool.query("INSERT INTO persons(id,name,student_id,normalized_student_id) VALUES ('rule-second','第二位成员','rule-second','rule-second')");
        await pool.query("INSERT INTO hr_info(id,name,student_id,org_id) VALUES ('rule-second-hr','第二位成员','rule-second','submit-a')");
        await pool.query("INSERT INTO organization_memberships(id,person_id,org_id,legacy_hr_id) VALUES ('rule-second-member','rule-second','submit-a','rule-second-hr')");
        await pool.query("INSERT INTO membership_assignments(id,membership_id,org_id,assignment_kind,department_id,identity_id) VALUES ('rule-second-assignment','rule-second-member','submit-a','staff','audit-department','audit-identity')");
        const editForm = { ...designationForm, clauseId: clause.id, designationAssignmentIds: ['audit-assignment', 'rule-second-assignment'] };
        await pool.query("UPDATE pub_merit_rule_clauses SET quota_limit=2, require_exact_quota=1 WHERE id=? AND org_id='submit-a'", [clause.id]);
        assert.equal((await post('submitMeritListDesignations', editForm)).status, 'success');
        await pool.query("UPDATE pub_merit_rule_clauses SET quota_limit=1 WHERE id=? AND org_id='submit-a'", [clause.id]);
        const rejected = await post('submitMeritListDesignations', editForm);
        assert.equal(rejected.status, 'quota_mismatch');
        assert.equal(rejected.quotaLimit, 1);
        const beforeCorrection = await post('getPublicMeritList', { activityId: 'rule-activity' });
        assert.equal(beforeCorrection.meritList.length, 2);
        assert(beforeCorrection.meritList.every(row => row.clauseId === clause.id));
        const source = path.resolve(__dirname, '../../../miniprogram/subpackages/workspace/pages/home/home.js');
        const toastSource = path.resolve(path.dirname(source), '../../../../utils/appToast.js');
        const toastModule = { exports: {} };
        const messages = [];
        const host = { render(value) { if (value) messages.push(value); } };
        const requests = [];
        // 使用真实自定义消息模块，仅替代微信组件的渲染宿主。
        vm.runInNewContext(fs.readFileSync(toastSource, 'utf8'), {
          module: toastModule, require: require('node:module').createRequire(toastSource),
          setTimeout, clearTimeout, getCurrentPages: () => [page]
        }, { filename: toastSource });
        const appToast = toastModule.exports;
        let pageDefinition;
        let corrected;
        vm.runInNewContext(fs.readFileSync(source, 'utf8'), {
          Page(value) { pageDefinition = value; },
          wx: {},
          require(name) {
            if (name.endsWith('/utils/appToast')) return appToast;
            if (name.endsWith('/utils/api')) return { async callFunction({ name: endpoint, data }) {
              requests.push(endpoint);
              const result = await post(endpoint, data);
              if (endpoint === 'submitMeritListDesignations') corrected = result;
              return result;
            } };
            if (name.endsWith('/utils/orgSession')) return {
              beginRequest() { return {}; }, isRequestCurrent() { return true; }, getSnapshot() { return { role: 'user' }; }
            };
            if (name.endsWith('/operationEvents') || name.includes('/locales/') || name.endsWith('/scoringPublicationView')) {
              return require(path.resolve(path.dirname(source), name));
            }
            return {};
          }
        }, { filename: source });
        const page = { ...pageDefinition, data: { ...pageDefinition.data, publicationActivity: { id: 'rule-activity' } },
          setData(patch) { Object.assign(this.data, patch); }, rebuildUserTabs() {} };
        page.showMeritList(beforeCorrection);
        page.openUserDesignation({ currentTarget: { dataset: { groupKey: page.data.meritRuleGroups[0].key } } });
        const candidate = page.data.userDesigHrList.find(row => row.assignmentId === 'rule-second-assignment');
        assert.equal(candidate.assignmentNatureName, '任职');
        appToast.registerInstance(host);
        try {
          await page.confirmSharedUserDesignation({ detail: { keys: [] } });
          assert.deepEqual(requests, []);
          assert.equal(page.data.showUserDesigPopup, true);
          assert.equal(messages.length, 1);
          assert.equal(messages[0].dialog.content, page.meritCopy().selectMore.replace('{missing}', '1'));
          assert.equal(messages[0].dialog.cancel, false);
          appToast.answerDialog(host, messages[0].dialog.id, 'confirm');
          await page.confirmSharedUserDesignation({ detail: { keys: ['rule-second-assignment'] } });
          assert.deepEqual(requests, ['submitMeritListDesignations', 'getPublicMeritList']);
          assert.equal(messages.length, 2);
          assert.equal(messages[1].state, 'success');
          assert.equal(messages[1].text, page.meritCopy().saveSuccess);
          assert.equal(page.data.showUserDesigPopup, false);
          assert.equal(page.data.userDesigSaving, false);
        } finally {
          appToast.unregisterInstance(host);
        }
        assert.equal(corrected.status, 'success', JSON.stringify(corrected));
        assert.deepEqual(corrected.designations.map(row => row.targetAssignmentId), ['rule-second-assignment']);
        const correctedRead = await post('getPublicMeritList', { activityId: 'rule-activity' });
        assert.deepEqual(correctedRead.meritList.map(row => row.assignmentId), ['rule-second-assignment']);
        await pool.query("UPDATE pub_merit_rule_clauses SET require_exact_quota=0 WHERE id=? AND org_id='submit-a'", [clause.id]);
        assert.equal((await post('submitMeritListDesignations', { ...designationForm, designationAssignmentIds: [] })).status, 'success');
        await pool.query("UPDATE membership_assignments SET status='inactive' WHERE id='rule-second-assignment' AND org_id='submit-a'");
        assert.equal((await post('saveResultPublication', { activityId: 'rule-activity', isPublished: false })).status, 'success');
        await pool.query(`INSERT INTO merit_list_designations
          (id,publication_id,clause_id,target_hr_id,target_assignment_id,target_context_snapshot,org_id,designated_by)
          VALUES (?,?,?,?,?,?,?,?)`, ['summary-target', publicationId, clause.id, 'audit-hr', 'audit-assignment',
          JSON.stringify({ name: '隔离评优成员', studentId: 'PRIVATE-SUMMARY-STUDENT', personId: reference.personId,
            assignmentId: 'audit-assignment', department: '原部门', identityCategory: '原身份', assignmentNature: 'staff' }), 'submit-a', reference.personId]);
        const summary = await post('getMeritListSummary', { activityId: 'rule-activity' });
        assert.equal(summary.status, 'success', JSON.stringify(summary));
        assert.equal(summary.groups.flatMap(group => group.members)[0].name, '隔离评优成员');
        assert(!JSON.stringify(summary).includes('PRIVATE-SUMMARY-STUDENT'));
        assert.equal((await post('exportMeritListSummary', { activityId: 'rule-activity' })).status, 'forbidden');
        const exportPermission = await grant('导出指定公示', ['scoring.publications.export'], [{ kind: 'records', ids: [publicationId] }]);
        assert.equal((await post('getResultPublication', { activityId: 'rule-activity' })).access.export, true);
        const exported = await post('exportMeritListSummary', { activityId: 'rule-activity' });
        assert.equal(exported.status, 'success', JSON.stringify(exported));
        assert.equal(exported.rowCount, 1);
        const workbook = new (require('exceljs').Workbook)();
        await workbook.xlsx.load(Buffer.from(exported.fileContent, 'base64'));
        const cells = JSON.stringify(workbook.worksheets[0].getSheetValues());
        assert(cells.includes('隔离评优成员'));
        assert(!cells.includes('PRIVATE-SUMMARY-STUDENT'));
        assert(!cells.includes('学号'));
        assert.equal((await post('getMeritListSummary', { activityId: 'published-activity' })).status, 'forbidden');
        assert.equal((await post('exportMeritListSummary', { activityId: 'published-activity' })).status, 'forbidden');
        const denyExport = await grant('禁止指定公示导出', ['scoring.publications.export'], [{ kind: 'records', ids: [publicationId] }], 'deny');
        assert.equal((await post('getResultPublication', { activityId: 'rule-activity' })).access.export, false);
        assert.equal((await post('exportMeritListSummary', { activityId: 'rule-activity' })).status, 'forbidden');
        assert.equal((await post('getMeritListSummary', { activityId: 'rule-activity' })).status, 'success');
        await revoke(denyExport);
        await revoke(exportPermission);
        assert.equal((await post('exportMeritListSummary', { activityId: 'rule-activity' })).status, 'forbidden');
        await pool.query('DELETE FROM merit_list_designations WHERE id=?', ['summary-target']);
      }
      assert.equal((await post('batchSavePub' + kind + 'Rules', { rules: [
        { ...ruleForm, id: made.id, clauses: [] }, { ...ruleForm, publicationId: 'published-result' }
      ] })).status, 'forbidden');
      assert.equal((await post('getResultPublication', { activityId: 'rule-activity' }))[listKey].find(row => row.id === made.id).clauses.length, 1);
      assert.equal((await post('batchDeletePub' + kind + 'Rules', { ruleIds: [made.id, 'not-authorized'] })).status, 'forbidden');
      assert.equal((await post('getResultPublication', { activityId: 'rule-activity' }))[listKey].length, 2);
      assert.equal((await post('deletePub' + kind + 'Rule', { ruleId: made.id })).status, 'success');
      assert.equal((await post('batchDeletePub' + kind + 'Rules', { ruleIds: batch.ids })).status, 'success');
      assert.equal((await post('getResultPublication', { activityId: 'rule-activity' }))[listKey].length, 0);
      if (prerequisite) assert.equal((await post('batchDeletePubViewRules', { ruleIds: prerequisite.ids })).status, 'success');
    }
    await revoke(deletePublicationRules);
    const generatedView = await Promise.all([post('generatePubViewRules', { publicationId }), post('generatePubViewRules', { publicationId })]);
    assert(generatedView.every(item => item.status === 'success'), JSON.stringify(generatedView));
    assert.deepEqual(generatedView.map(item => item.createdCount).sort(), [0, 1]);
    const generatedMerit = await post('generatePubMeritRules', { publicationId });
    assert.equal(generatedMerit.status, 'success', JSON.stringify(generatedMerit));
    assert.equal(generatedMerit.createdCount, 1);
    assert.equal((await post('generatePubMeritRules', { publicationId })).createdCount, 0);
    assert.equal((await post('generatePubViewRules', { publicationId: 'published-result' })).status, 'forbidden');
    assert.equal((await post('generatePubMeritRules', { publicationId: 'published-result' })).status, 'forbidden');
    assert.equal((await post('saveResultPublication', { activityId: 'rule-activity', isPublished: true })).status, 'success');
    let storedPublication = (await pool.query('SELECT * FROM result_publications WHERE id=?', [publicationId]))[0][0];
    assert.equal(storedPublication.is_published, 1);
    assert.equal(storedPublication.published_by, reference.personId);
    const publicationBlock = await grant('禁止公示修改', ['scoring.publications.update'], [{ kind: 'records', ids: [publicationId] }], 'deny');
    assert.equal((await post('getResultPublication', { activityId: 'rule-activity' })).access.update, false);
    assert.equal((await post('saveResultPublication', { activityId: 'rule-activity', isPublished: false })).status, 'forbidden');
    assert.equal((await pool.query('SELECT is_published FROM result_publications WHERE id=?', [publicationId]))[0][0].is_published, 1);
    await revoke(publicationBlock);
    assert.equal((await post('saveResultPublication', { activityId: 'published-activity', isPublished: false })).status, 'forbidden');
    assert.equal((await post('saveResultPublication', { activityId: 'rule-activity', isPublished: false })).status, 'success');
    storedPublication = (await pool.query('SELECT * FROM result_publications WHERE id=?', [publicationId]))[0][0];
    assert.equal(storedPublication.is_published, 0);
    assert(storedPublication.published_at);
    const outbox = require('../../src/modules/audit/models/notificationOutbox');
    const originalEnqueue = outbox.enqueue;
    try {
      outbox.enqueue = async () => { throw new Error('isolated_publication_outbox_failure'); };
      assert.equal((await post('saveResultPublication', { activityId: 'rule-activity', isPublished: true })).status, 'error');
      assert.equal((await pool.query('SELECT is_published FROM result_publications WHERE id=?', [publicationId]))[0][0].is_published, 0);
    } finally { outbox.enqueue = originalEnqueue; }
    assert.equal((await post('saveResultPublication', { activityId: 'rule-activity', isPublished: true })).status, 'success');
    assert.equal((await post('getResultPublication', { activityId: 'rule-activity' })).publication.isPublished, true);
    await revoke(updatePublication);
    await revoke(readPublication);
    const exportOnly = await grant('只导出该活动公示', ['scoring.publications.export'], [{ kind: 'records', ids: [publicationId] }]);
    assert.deepEqual((await post('listScorePublicationActivities')).list, [
      { id: 'rule-activity', name: '规则授权活动', targetKind: 'person', canOpen: false, canCreate: false, canExport: true }
    ]);
    assert.deepEqual((await post('listScoreActivities')).list, []);
    assert.equal((await post('exportMeritListSummary', { activityId: 'rule-activity' })).status, 'success');
    assert.equal((await post('getMeritListSummary', { activityId: 'rule-activity' })).status, 'forbidden');
    assert.equal((await post('getResultPublication', { activityId: 'rule-activity' })).status, 'forbidden');
    await revoke(exportOnly);
    assert.equal((await post('saveResultPublication', { activityId: 'rule-activity', isPublished: true })).status, 'forbidden');
    assert.equal((await post('saveRateRule', form)).status, 'forbidden');
    const create = await grant('允许新增评分规则', ['scoring.rules.create']);
    const first = await post('saveRateRule', form);
    assert.equal(first.status, 'success', JSON.stringify(first));
    const scoringTodos = async (countOnly) => orgStorage.run(reference.organizationId, async () => {
      const profile = (await pool.query("SELECT * FROM hr_info WHERE id='audit-hr' AND org_id='submit-a'"))[0][0];
      const actor = { type: 'user', id: profile.id, profile, personId: reference.personId,
        contextId: reference.contextId, assignmentId: 'audit-assignment', membershipId: 'audit-member' };
      const todos = await require('../../src/modules/audit/services/todoService').listAll(actor, reference.organizationId,
        { countOnly, authorizationReference: reference });
      return todos.filter(item => item.category === 'scoring');
    });
    await require('./scoringResultAuthorizationCases')({ pool, post, grant, revoke, scoringTodos, ruleForm: { ...form, id: first.id } });
    const second = await post('saveRateRule', { ...form, scorerDepartmentId: 'rule-other-department' });
    assert.equal(second.status, 'success', JSON.stringify(second));
    assert.equal((await post('saveRateRule', { ...form, mode: 'replace', allowSelfAssessment: false })).status, 'forbidden');
    await pool.query(`INSERT INTO rate_target_rules(id,activity_id,scorer_department_id,scorer_identity_id,scorer_key,org_id,created_at)
      VALUES ('rule-duplicate','rule-activity','audit-department','audit-identity','audit-department::audit-identity','submit-a','2099-01-01')`);
    assert.equal((await post('generateRateTargetRules', { activityId: 'rule-activity' })).status, 'forbidden');
    assert.equal(Number((await pool.query('SELECT COUNT(*) AS count FROM rate_target_rules WHERE activity_id=?', ['rule-activity']))[0][0].count), 3);
    const clean = await grant('清理重复规则', ['scoring.rules.delete']);
    const generated = await post('generateRateTargetRules', { activityId: 'rule-activity' });
    assert.equal(generated.status, 'success', JSON.stringify(generated));
    assert.equal(generated.removedDuplicateCount, 1);
    await revoke(clean);
    const noRuleAccess = await post('listRateRules', {});
    assert.equal(noRuleAccess.rules.length, 0);
    assert(noRuleAccess.configurationCandidates.departments.length > 0, '新增配置权仍可选择候选，不要求同时拥有旧规则读取权');
    const selected = await grant('只维护第一条规则', ['scoring.rules.read', 'scoring.rules.update', 'scoring.rules.delete'],
      [{ kind: 'records', ids: [first.id] }]);
    assert.deepEqual((await post('listRateRules', {})).rules.map(row => row.id), [first.id]);
    const ruleCandidates = (await post('listRateRules', {})).configurationCandidates;
    assert(ruleCandidates.departments.some(item => item.id === 'audit-department'));
    assert(ruleCandidates.identities.some(item => item.id === 'audit-identity'));
    assert(ruleCandidates.templates.some(item => item.id === 'rule-template'));
    assert(ruleCandidates.templates.every(item => Object.keys(item).sort().join(',') === 'id,name'));
    assert(ruleCandidates.departments.every(item => Object.keys(item).sort().join(',') === 'id,name'));
    const scopedForm = { ...form, id: first.id, natureIds: ['staff'],
      clauses: form.clauses.map(clause => ({ ...clause, natureIds: ['staff'] })) };
    const scopedSaved = await post('saveRateRule', scopedForm);
    assert.equal(scopedSaved.status, 'success', JSON.stringify(scopedSaved));
    await pool.query("INSERT IGNORE INTO identity_nature_links(org_id,identity_id,nature_id) VALUES ('submit-a','audit-identity','liaison')");
    const disjointNatureClauses = [
      { ...scopedForm.clauses[0], natureIds: ['staff'] },
      { ...scopedForm.clauses[0], natureIds: ['liaison'] }
    ];
    assert.equal((await post('saveRateRule', {
      ...scopedForm, natureIds: ['staff', 'liaison'], clauses: disjointNatureClauses
    })).status, 'success', '同一范围按互不重叠的岗位性质分设条款必须允许保存');
    const overlapResult = await post('saveRateRule', {
      ...scopedForm,
      natureIds: ['staff', 'liaison'],
      clauses: [
        { ...scopedForm.clauses[0], natureIds: ['staff'] },
        { ...scopedForm.clauses[0], natureIds: ['staff', 'liaison'] }
      ]
    });
    assert.equal(overlapResult.status, 'duplicate_clause', '同一评分人命中两条评分条款时不能保存含糊配置');
    assert.equal((await post('listRateRules', {})).rules.find(rule => rule.id === first.id).clauses.length, 2);
    assert.equal((await post('saveRateRule', scopedForm)).status, 'success');
    const scopedReadBack = (await post('listRateRules', {})).rules[0];
    assert.deepEqual(scopedReadBack.natureIds, ['staff']);
    assert.deepEqual(scopedReadBack.clauses[0].natureIds, ['staff']);
    assert.equal((await post('saveRateRule', { ...scopedForm, natureIds: ['missing-nature'] })).status, 'identity_nature_invalid');
    assert.deepEqual((await post('listRateRules', {})).rules[0].natureIds, ['staff']);
    assert.equal((await post('saveRateRule', { ...form, id: first.id, allowSelfAssessment: false })).status, 'success');
    assert.equal((await post('listRateRules', {})).rules[0].allowSelfAssessment, false);
    assert.deepEqual((await post('listRateRules', {})).rules[0].natureIds, ['staff']);
    assert.deepEqual((await post('listRateRules', {})).rules[0].clauses[0].natureIds, ['staff']);
    assert.equal((await post('batchSaveRateRules', { rules: [
      { ...form, id: first.id, allowSelfAssessment: true },
      { ...form, id: second.id, scorerDepartmentId: 'rule-other-department' }
    ] })).status, 'forbidden');
    assert.equal((await post('listRateRules', {})).rules[0].allowSelfAssessment, false);
    const deny = await grant('禁止第一条规则修改', ['scoring.rules.update'], [{ kind: 'records', ids: [first.id] }], 'deny');
    assert.equal((await post('saveRateRule', { ...form, id: first.id })).status, 'forbidden');
    await revoke(deny);
    assert.equal((await post('deleteRateRule', { id: second.id })).status, 'forbidden');
    assert.equal((await post('deleteRateRule', { id: first.id })).status, 'success');
    assert.equal(Number((await pool.query('SELECT COUNT(*) AS count FROM rate_rule_clauses WHERE rule_id=?', [first.id]))[0][0].count), 0);
    assert.equal(Number((await pool.query('SELECT COUNT(*) AS count FROM rate_target_rules WHERE id=?', [second.id]))[0][0].count), 1);
    await revoke(selected);
    // 只有新增权时可以生成新类别，不能借重新生成改写既有类别。
    const generateBody = { activityId: 'rule-activity' };
    const generatedNew = await post('generateRateTargetRules', generateBody);
    assert.equal(generatedNew.status, 'success', JSON.stringify(generatedNew));
    assert.equal(generatedNew.createdCount, 1);
    const [fresh] = (await pool.query("SELECT id,nature_ids FROM rate_target_rules WHERE org_id='submit-a' AND activity_id='rule-activity' AND scorer_key='audit-department::audit-identity'"))[0];
    assert.deepEqual(fresh.nature_ids, ['staff']);
    await pool.query("UPDATE rate_target_rules SET nature_ids=NULL,allow_self_assessment=0 WHERE id=? AND org_id='submit-a'", [fresh.id]);
    assert.equal((await post('generateRateTargetRules', generateBody)).status, 'forbidden');
    const maintain = await grant('维护生成的评分人类别', ['scoring.rules.read', 'scoring.rules.update', 'scoring.rules.delete'],
      [{ kind: 'records', ids: [fresh.id] }]);
    const readGenerated = async () => (await post('listRateRules', generateBody)).rules.find(row => row.id === fresh.id);
    assert.equal((await readGenerated()).natureIds, null);
    const repaired = await post('generateRateTargetRules', generateBody);
    assert.equal(repaired.status, 'success', JSON.stringify(repaired));
    assert.equal(repaired.createdCount, 0);
    const empty = await readGenerated();
    assert.deepEqual(empty.natureIds, ['staff']);
    assert.equal(empty.allowSelfAssessment, false);
    assert.deepEqual(empty.clauses, []);
    const batch = await post('batchSaveRateRules', { rules: [{ ...form, id: empty.id, mode: 'replace',
      scorerSelection: empty.scorerSelection, scorerAssignmentIds: empty.scorerAssignmentIds,
      natureIds: empty.natureIds, allowSelfAssessment: empty.allowSelfAssessment,
      clauses: form.clauses.map(clause => ({ ...clause, natureIds: ['staff'] })) }] });
    assert.equal(batch.status, 'success', JSON.stringify(batch));
    const configured = await readGenerated();
    assert.deepEqual(configured.natureIds, ['staff']);
    assert.equal(configured.allowSelfAssessment, false);
    assert.deepEqual(configured.clauses[0].natureIds, ['staff']);
    assert.equal((await post('generateRateTargetRules', generateBody)).createdCount, 0);
    assert.deepEqual(await readGenerated(), configured);
    assert.equal((await post('deleteRateRule', { id: fresh.id })).status, 'success');
    await revoke(maintain);
    await revoke(create);
    assert.equal((await post('saveRateRule', form)).status, 'forbidden');
    console.log('评分规则5入口与公示管理15入口：真实HTTP/MySQL保存回读、岗位评优指定、指定范围、批量回滚、并发生成、发布通知失败回滚、汇总与Excel隐私及撤权通过');
  } finally {
    routeRules.delete('/unadaptedAuthorizationFixture');
    await new Promise(resolve => server.close(resolve));
  }
};
